import type { CamOperation, CamStrategy, CamTool } from '../../../config/camStrategy';
import type { CamConfig } from '../../../config/cam';
import { boardToMachine } from '../../../config/cam';
import { boardSpan } from '../../geometry/outline';
import { crownRiseAt, radiusAt } from '../../geometry/surface';
import type { Point2 } from '../../geometry/types';
import type { FretboardParams } from '../../params';
import type { Move } from '../toolpath';
import { offsetConvex } from '../polygon';
import { depthLevels, heights } from './common';

/**
 * Frontside surfacing (F1b) and outline contours (F3–F6), see docs/design.md §8.10. The board lies
 * glue face down on the index pins; machine Z equals board Z.
 */

/**
 * Tip height of a ball end mill (radius `rb`) whose centre is at board position (x, y), resting on
 * the radius surface: on a cylinder of radius R the ball centre lies on the concentric cylinder of
 * radius R + rb (exact drop-cutter in the XZ plane; the surface changes so slowly along y that
 * y contacts are negligible). Beyond the board edges the radius continues, so the edges get the
 * same finish as the rest and the waste next to the board ends up slightly below the edge
 * thickness. y is clamped to the board.
 */
export function ballTipZ(p: FretboardParams, x: number, y: number, rb: number): number {
  // The board's Y range: on a fanned board up to its furthest corners (iteration 22).
  const span = boardSpan(p);
  const yc = Math.min(Math.max(y, span.min), span.max);
  const R = radiusAt(p, yc);
  if (R === null) throw new Error('ballTipZ needs a radiused board');
  const axis = p.thickness + crownRiseAt(p, yc) - R;
  return axis + Math.sqrt((R + rb) ** 2 - x * x) - rb;
}

/** Removes points that lie within `tolerance` of the chord between their kept neighbours. */
function simplify<P extends { t: number; z: number }>(points: P[], tolerance: number): P[] {
  const out = [points[0]!];
  let anchor = 0;
  for (let i = 2; i < points.length; i++) {
    const a = points[anchor]!;
    const b = points[i]!;
    const ok = points.slice(anchor + 1, i).every((q) => {
      const t = (q.t - a.t) / (b.t - a.t);
      return Math.abs(a.z + t * (b.z - a.z) - q.z) <= tolerance;
    });
    if (!ok) {
      out.push(points[i - 1]!);
      anchor = i - 1;
    }
  }
  out.push(points.at(-1)!);
  return out;
}

const SAMPLE_STEP = 2;

/** The y interval where the vertical line at `x` lies inside a convex polygon, or null. */
function clipToConvex(x: number, poly: Point2[]): [number, number] | null {
  const ys: number[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    if (Math.min(a.x, b.x) - 1e-9 > x || Math.max(a.x, b.x) + 1e-9 < x) return;
    if (Math.abs(b.x - a.x) < 1e-12) ys.push(a.y, b.y);
    else ys.push(a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x));
  });
  return ys.length === 0 ? null : [Math.min(...ys), Math.max(...ys)];
}

/** Board points from `a` to `b`, at most SAMPLE_STEP apart, with the exact ball tip height. */
function sampleLine(p: FretboardParams, a: Point2, b: Point2, rb: number, tol: number) {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(len / SAMPLE_STEP));
  const pts = Array.from({ length: n + 1 }, (_, k) => {
    const x = a.x + ((b.x - a.x) * k) / n;
    const y = a.y + ((b.y - a.y) * k) / n;
    return { x, y, t: (len * k) / n, z: ballTipZ(p, x, y, rb) };
  });
  return simplify(pts, tol);
}

/**
 * F1b: parallel finishing passes with a ball end mill along Y (zigzag), one pass over the full
 * depth. The tool centre stays within the board outline offset by `boundaryOffset`: passes are
 * clipped to that boundary and linked along it, with the exact tip height sampled on the links as
 * well. The tool enters with one plunge at the start of the first pass.
 */
export function radiusSurfacingMoves(
  p: FretboardParams,
  outline: Point2[],
  op: CamOperation,
  tool: CamTool,
  strategy: CamStrategy,
  config: CamConfig,
  stockTop: number,
): Move[] {
  const h = heights(op, strategy, stockTop);
  const rb = tool.diameter / 2;
  const stepover = op.stepover ?? rb / 2;
  const tol = strategy.defaults.tolerance / 4;
  const boundary = offsetConvex(outline, op.boundaryOffset ?? 0);
  const xMin = Math.min(...boundary.map((q) => q.x));
  const xMax = Math.max(...boundary.map((q) => q.x));
  const n = Math.max(1, Math.ceil((xMax - xMin) / stepover - 1e-9));
  const cut = op.feeds.cutting ?? 0;
  const plunge = op.feeds.plunge ?? cut;
  const to = (q: { x: number; y: number; z: number }) =>
    boardToMachine({ x: q.x, y: q.y, z: q.z }, 'front', 0, config);

  const moves: Move[] = [{ type: 'rapid', z: h.clearance }];
  let last: Point2 | null = null;
  let forward = true;
  for (let i = 0; i <= n; i++) {
    // Keep the outermost passes just inside the boundary despite rounding.
    const x = Math.min(Math.max(xMin + ((xMax - xMin) * i) / n, xMin + 1e-6), xMax - 1e-6);
    const span = clipToConvex(x, boundary);
    // The outermost passes may touch the boundary only at a corner: nothing to cut there.
    if (!span || span[1] - span[0] < 1e-3) continue;
    const [y0, y1] = forward ? span : [span[1], span[0]];
    forward = !forward;
    const start = { x, y: y0 };
    if (!last) {
      const first = to({ ...start, z: ballTipZ(p, x, y0, rb) });
      moves.push({ type: 'rapid', x: first.x, y: first.y });
      moves.push({ type: 'rapid', z: stockTop + h.feedAbove });
      moves.push({ type: 'feed', ...first, feed: plunge });
    } else {
      for (const q of sampleLine(p, last, start, rb, tol).slice(1)) {
        moves.push({ type: 'feed', ...to(q), feed: cut });
      }
    }
    for (const q of sampleLine(p, start, { x, y: y1 }, rb, tol).slice(1)) {
      moves.push({ type: 'feed', ...to(q), feed: cut });
    }
    last = { x, y: y1 };
  }
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}

export type Edge = 'edgeNut' | 'edgeTreble' | 'edgeBodyEnd' | 'edgeBass';

/**
 * The board edge in machine coordinates, directed so that the outline is run clockwise seen from
 * above (climb milling outside with M3). Board → machine flips Y, so this is the board outline
 * (counter-clockwise in board coordinates) in its own order.
 */
export function edgeSegment(outline: Point2[], edge: Edge, config: CamConfig): [Point2, Point2] {
  const [bassNut, trebleNut, trebleEnd, bassEnd] = outline;
  if (!bassNut || !trebleNut || !trebleEnd || !bassEnd) throw new Error('outline needs 4 corners');
  const pairs: Record<Edge, [Point2, Point2]> = {
    edgeNut: [bassNut, trebleNut],
    edgeTreble: [trebleNut, trebleEnd],
    edgeBodyEnd: [trebleEnd, bassEnd],
    edgeBass: [bassEnd, bassNut],
  };
  const m = (pt: Point2) => {
    const q = boardToMachine({ ...pt, z: 0 }, 'front', 0, config);
    return { x: q.x, y: q.y };
  };
  return [m(pairs[edge][0]), m(pairs[edge][1])];
}

/**
 * F3–F6: one board edge as an open contour, extended by `extension` at both ends. Roughing levels
 * (≤ stepdown, from the stock top to the bottom) run `count × stepover` outside the final path;
 * then the finishing passes at full depth step in to the final offset (tool radius). Every pass
 * runs in the climb direction: retract, rapid back to the start, plunge outside the part.
 */
export function edgeContourMoves(
  op: CamOperation,
  tool: CamTool,
  strategy: CamStrategy,
  segment: [Point2, Point2],
  stockTop: number,
  bottom: number,
): Move[] {
  const h = heights(op, strategy, stockTop);
  const [a, b] = segment;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  // Outward normal: left of the direction of a clockwise outline.
  const nrm = { x: -u.y, y: u.x };
  const ext = op.extension ?? 0;
  const r = tool.diameter / 2 + op.stockToLeave.radial;
  const fin = op.finishingStepovers ?? { count: 0, stepover: 0 };
  const levels = depthLevels(
    stockTop,
    bottom,
    typeof op.depth.stepdown === 'number' ? op.depth.stepdown : stockTop - bottom,
    op.depth.even,
  );
  const passes = [
    ...levels.map((z) => ({ z, offset: r + fin.count * fin.stepover })),
    ...Array.from({ length: fin.count }, (_, k) => ({
      z: bottom,
      offset: r + (fin.count - 1 - k) * fin.stepover,
    })),
  ];
  const cut = op.feeds.cutting ?? 0;
  const plunge = op.feeds.plunge ?? cut;

  const moves: Move[] = [{ type: 'rapid', z: h.clearance }];
  passes.forEach(({ z, offset }, k) => {
    const start = { x: a.x - ext * u.x + offset * nrm.x, y: a.y - ext * u.y + offset * nrm.y };
    const end = { x: b.x + ext * u.x + offset * nrm.x, y: b.y + ext * u.y + offset * nrm.y };
    if (k > 0) moves.push({ type: 'rapid', z: h.retract });
    moves.push({ type: 'rapid', x: start.x, y: start.y });
    moves.push({ type: 'rapid', z: stockTop + h.feedAbove });
    moves.push({ type: 'feed', ...start, z, feed: plunge });
    moves.push({ type: 'feed', ...end, z, feed: cut });
  });
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}
