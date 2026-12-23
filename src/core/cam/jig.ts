import { CAM_CONFIG, type CamConfig } from '../../config/cam';
import {
  CAM_STRATEGY,
  toolByNumber,
  type CamOperation,
  type CamStrategy,
  type CamTool,
} from '../../config/camStrategy';
import type { FretboardGeometry } from '../fretboard';
import { lineY } from '../geometry/fan';
import type { Point2 } from '../geometry/types';
import type { FretboardParams } from '../params';
import { boardPins, type BoardPins } from '../pins';
import {
  capFeeds,
  enabledOps,
  fmt,
  scaleComment,
  section,
  type CamOptions,
  type CamResult,
} from './job';
import { depthLevels, heights } from './ops/common';
import { holeMoves, holeOperation, holeSpec } from './ops/holes';
import { perimeter, withOrientation, offsetConvex } from './polygon';
import type { CamIssue, Move } from './toolpath';

/**
 * The glue-up drilling jig (iteration 23, docs/design.md §8.14): a plywood template with the exact
 * board outline from the nut to the body end and the index pin holes. Laid on the neck and the top
 * like the board, it guides the drill for the dowels that align the board while it is glued.
 *
 * Coordinates: the jig lies on the spoilboard as the board lies on the neck, seen from above:
 * X = board x (treble side toward +X), Y = −board y (the body end toward −Y), X0 Y0 = the nut on
 * the centreline, Z0 = the plywood top.
 */

/** Removes repeated and collinear points of a closed polygon. */
function simplify(pts: Point2[]): Point2[] {
  const out: Point2[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-6) out.push(p);
  }
  if (out.length > 1 && Math.hypot(out[0]!.x - out.at(-1)!.x, out[0]!.y - out.at(-1)!.y) <= 1e-6) {
    out.pop();
  }
  return out.filter((p, i) => {
    const a = out[(i - 1 + out.length) % out.length]!;
    const b = out[(i + 1) % out.length]!;
    const cross = (p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x);
    return Math.abs(cross) > 1e-9;
  });
}

/**
 * The jig outline in board coordinates: the board outline from the nut line (fret 0; slanted on a
 * fanned board) to the body end. A zero fret or a nut slot extends the board beyond the nut; that
 * part is cut off.
 */
export function jigOutline(geometry: FretboardGeometry): Point2[] {
  const line = geometry.nutLine;
  const side = (p: Point2) => p.y - lineY(line, p.x);
  const pts = geometry.outline;
  const out: Point2[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      out.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
    }
  });
  return simplify(out);
}

/** A point of the jig in machine coordinates. */
export function jigToMachine(p: Point2): Point2 {
  return { x: p.x, y: p.y === 0 ? 0 : -p.y };
}

/** Pins whose hole reaches beyond the nut line, i.e. outside the jig. */
function pinsOutsideJig(geometry: FretboardGeometry, pins: BoardPins): CamIssue[] {
  const r = pins.diameter / 2;
  const { nutLine } = geometry;
  const k = Math.sqrt(1 + nutLine.slope * nutLine.slope);
  return pins.positions
    .filter((p) => (p.y - lineY(nutLine, p.x)) / k < r - 1e-9)
    .map((p) => ({ code: 'pinOutsideJig' as const, values: { x: p.x, y: p.y } }));
}

/**
 * J2: the outline as a closed outside contour (climb milling, clockwise with M3), in even levels
 * down to `bottom`. On the levels below the tab top the tool lifts over the holding tabs: `count`
 * bridges of `width`, evenly spaced along the contour.
 */
export function jigOutlineMoves(
  op: CamOperation,
  tool: CamTool,
  strategy: CamStrategy,
  outline: Point2[],
  thickness: number,
  bottom: number,
): Move[] {
  const h = heights(op, strategy, 0);
  const path = withOrientation(offsetConvex(outline, tool.diameter / 2), true);
  const lap = perimeter(path);
  const stepdown = typeof op.depth.stepdown === 'number' ? op.depth.stepdown : Infinity;
  const levels = depthLevels(0, bottom, stepdown, op.depth.even);
  const cut = op.feeds.cutting ?? 0;
  const plunge = op.feeds.plunge ?? cut;
  const tabs = op.tabs;
  const tabTop = tabs ? -thickness + tabs.height : -Infinity;
  // The tool centre leaves a gap of the bridge width plus the tool diameter over each tab.
  const gap = tabs ? tabs.width + tool.diameter : 0;
  const centres = tabs
    ? Array.from({ length: tabs.count }, (_, k) => ((k + 0.5) * lap) / tabs.count)
    : [];
  const inTab = (s: number) => centres.some((c) => Math.abs(s - c) < gap / 2);
  // A level less than 0.1 mm below the tab top cuts through: lifting would leave no tab worth it.
  const zAt = (s: number, level: number) => (level < tabTop - 0.1 && inTab(s) ? tabTop : level);

  // The contour as points with their distance along it, split at the tab ends.
  const breaks = centres.flatMap((c) => [c - gap / 2, c + gap / 2]).filter((s) => s > 0 && s < lap);
  const points: { p: Point2; s: number }[] = [{ p: path[0]!, s: 0 }];
  let s = 0;
  path.forEach((a, i) => {
    const b = path[(i + 1) % path.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    for (const t of breaks.filter((x) => x > s && x < s + len).sort((x, y) => x - y)) {
      const f = (t - s) / len;
      points.push({ p: { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) }, s: t });
    }
    s += len;
    points.push({ p: b, s });
  });

  const start = path[0]!;
  const moves: Move[] = [
    { type: 'rapid', z: h.clearance },
    { type: 'rapid', x: start.x, y: start.y },
    { type: 'rapid', z: h.feedAbove },
  ];
  levels.forEach((level, k) => {
    moves.push({
      type: 'comment',
      text: `Level ${k + 1} of ${levels.length}: Z${level.toFixed(3)}`,
    });
    let z = zAt(0, level);
    moves.push({ type: 'feed', x: start.x, y: start.y, z, feed: plunge });
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const zSeg = zAt((a.s + b.s) / 2, level);
      if (zSeg !== z) {
        moves.push({ type: 'feed', x: a.p.x, y: a.p.y, z: zSeg, feed: zSeg > z ? cut : plunge });
        z = zSeg;
      }
      moves.push({ type: 'feed', x: b.p.x, y: b.p.y, z, feed: cut });
    }
  });
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}

/** Bottom of the jig cuts: through the plywood plus the operation's bottom offset (below 0). */
function jigBottom(op: CamOperation, config: CamConfig): number {
  return -config.jig.thickness + op.depth.bottomOffset;
}

/**
 * The jig program (J1 holes, then J2 outline with tabs). The holes are cut like the backside's pin
 * holes (B2): with the grid's tool for Grid pins, helically if the tool is smaller than the pin.
 */
export function buildJigProgram(
  params: FretboardParams,
  geometry: FretboardGeometry,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamOptions = {},
): CamResult {
  const { setup, ops: enabled } = enabledOps(strategy, 'jig');
  const pins = boardPins(geometry, config);
  const ops = enabled.filter((op) => op.geometry !== 'jigHoles' || pins.positions.length > 0);
  const issues = pinsOutsideJig(geometry, pins);
  const holeOp = ops.find((op) => op.geometry === 'jigHoles');
  if (holeOp) {
    const tool = toolByNumber(holeOperation(holeOp, pins).tool, strategy);
    if (tool.diameter > pins.diameter + 1e-9) {
      issues.push({
        code: 'toolWiderThanPin',
        values: { tool: tool.diameter, pin: pins.diameter, number: tool.number },
      });
    }
  }
  if (issues.length > 0) return { ok: false, issues };

  const outline = jigOutline(geometry).map(jigToMachine);
  const holes = pins.positions.map(jigToMachine);
  const rawSections = ops.map((op) => {
    const bottom = jigBottom(op, config);
    switch (op.geometry) {
      case 'jigHoles': {
        const resolved = holeOperation(op, pins);
        const spec = holeSpec(resolved, pins, strategy, config);
        return section(resolved, strategy, holeMoves(resolved, strategy, holes, 0, bottom, spec));
      }
      case 'jigOutline': {
        const tool = toolByNumber(op.tool, strategy);
        const moves = jigOutlineMoves(op, tool, strategy, outline, config.jig.thickness, bottom);
        return section(op, strategy, moves);
      }
      default:
        throw new Error(`jig operation ${op.id}: geometry ${op.geometry} is not supported`);
    }
  });
  const { sections, notes: feedNotes } = capFeeds(rawSections, config.machine.maxCuttingFeedrate);

  const contour = ops.find((op) => op.geometry === 'jigOutline');
  const margin = contour ? toolByNumber(contour.tool, strategy).diameter + 5 : 5;
  const xs = outline.map((p) => p.x);
  const ys = outline.map((p) => p.y);
  const width = Math.max(...xs) - Math.min(...xs) + 2 * margin;
  const length = Math.max(...ys) - Math.min(...ys) + 2 * margin;
  const t = config.jig.thickness;
  const through = contour ? -contour.depth.bottomOffset : 0;
  return {
    ok: true,
    program: {
      programNumber: config.wcs.programNumber,
      workOffset: config.wcs.workOffset,
      comment: `Fretboard Designer - ${params.instrumentType} ${scaleComment(params)} - ${setup.name}`,
      notes: [
        `JIG: ${fmt(t)} mm plywood, at least ${fmt(width)} x ${fmt(length)} mm, fixed on the spoilboard`,
        `${config.wcs.workOffset}: X0 Y0 = nut on the centerline, Z0 = plywood top; body end toward -Y, treble side toward +X`,
        ...(through > 0 ? [`Cuts ${fmt(through)} mm into the spoilboard`] : []),
        ...(pins.positions.length > 0
          ? [
              `HOLES: ${pins.positions.length} x ${fmt(pins.diameter)} mm, at the index pins of the board`,
              'USE: lay the jig on the neck and the top like the board, this side up, and drill through the holes',
            ]
          : []),
        ...(contour?.tabs
          ? [
              `TABS: ${contour.tabs.count} x ${fmt(contour.tabs.width)} mm, ${fmt(contour.tabs.height)} mm high: cut the jig free after the program`,
            ]
          : []),
        ...feedNotes,
      ],
      sections,
    },
  };
}
