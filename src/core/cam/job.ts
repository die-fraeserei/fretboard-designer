import { CAM_CONFIG, boardToMachine, type CamConfig } from '../../config/cam';
import { boardPins, gridToMachine, pinSlotWarnings } from '../pins';
import {
  CAM_STRATEGY,
  toolByNumber,
  type CamOperation,
  type CamStrategy,
} from '../../config/camStrategy';
import type { FretboardGeometry } from '../fretboard';
import { halfWidthAt } from '../geometry/outline';
import { radiusAt } from '../geometry/surface';
import type { Point2 } from '../geometry/types';
import type { FretboardParams } from '../params';
import { planBacksideFacing } from './facing';
import { facingMoves, roughContourMoves, type Rect } from './ops/backside';
import { holeMoves, holeOperation, holeSpec } from './ops/holes';
import { depthLevels } from './ops/common';
import { fretSlotMoves } from './ops/fretSlots';
import { nutSlotMoves, nutSlotTop } from './ops/nutSlot';
import { edgeContourMoves, edgeSegment, radiusSurfacingMoves, type Edge } from './ops/frontside';
import { offsetConvex } from './polygon';
import type { CamIssue, CamProgram, Move, ToolpathSection } from './toolpath';

export type CamResult = { ok: true; program: CamProgram } | { ok: false; issues: CamIssue[] };

export interface CamOptions {
  strategy?: CamStrategy;
  config?: CamConfig;
}

export const fmt = (v: number) => `${Number(v.toFixed(3))}`;

/** Thickness after the backside (= frontside stock top): crown plus the backside allowance (§8.6). */
export function frontStockTop(geometry: FretboardGeometry, config: CamConfig = CAM_CONFIG): number {
  return geometry.maxCrownThickness + config.stock.backsideAllowance;
}

function maxHalfWidth(geometry: FretboardGeometry): number {
  return Math.max(...geometry.outline.map((pt) => Math.abs(pt.x)));
}

/** Blank rectangle in machine coordinates: board bounding box plus `stock.sideOffset`. */
export function stockRect(geometry: FretboardGeometry, config: CamConfig = CAM_CONFIG): Rect {
  const { nut } = config.fixture;
  const m = config.stock.sideOffset;
  const hw = maxHalfWidth(geometry);
  return {
    xMin: nut.x - hw - m,
    xMax: nut.x + hw + m,
    yMin: nut.y - geometry.end - m,
    yMax: nut.y - geometry.start + m,
  };
}

/**
 * Checks that do not depend on a specific operation. The fixture's `nut` point is the scale origin
 * (y = 0); a zero fret or a nut slot extends the board beyond it, towards the fixture end.
 */
export function fixtureIssues(geometry: FretboardGeometry, config: CamConfig): CamIssue[] {
  const { nut, sizeX, sizeY } = config.fixture;
  const hw = maxHalfWidth(geometry);
  const issues: CamIssue[] = [];
  if (nut.y - geometry.end < 0 || nut.x - hw < 0 || nut.x + hw > sizeX) {
    issues.push({
      code: 'boardExceedsFixture',
      values: { length: geometry.end, maxLength: nut.y },
    });
  }
  if (nut.y - geometry.start > sizeY) {
    issues.push({
      code: 'boardExceedsFixtureHead',
      values: { length: -geometry.start, maxLength: sizeY - nut.y },
    });
  }
  return issues;
}

function zMin(moves: Move[]): number {
  return Math.min(...moves.flatMap((m) => (m.type === 'feed' ? [m.z] : [])));
}

export function section(op: CamOperation, strategy: CamStrategy, moves: Move[]): ToolpathSection {
  const tool = toolByNumber(op.tool, strategy);
  return { id: op.id, name: op.name, tool, spindleRpm: tool.spindleRpm, zMin: zMin(moves), moves };
}

/**
 * Caps every cutting feed at the machine's maximum (iteration 17). Returns the sections and a note
 * for the program header naming the operations whose feeds were capped, or none.
 */
export function capFeeds(
  sections: ToolpathSection[],
  max: number,
): { sections: ToolpathSection[]; notes: string[] } {
  const capped: string[] = [];
  const out = sections.map((s) => {
    if (!s.moves.some((m) => m.type === 'feed' && m.feed > max)) return s;
    capped.push(s.id);
    return {
      ...s,
      moves: s.moves.map((m) => (m.type === 'feed' && m.feed > max ? { ...m, feed: max } : m)),
    };
  });
  const notes =
    capped.length > 0
      ? [`Feeds of ${capped.join(', ')} capped at the machine maximum of ${fmt(max)} mm/min`]
      : [];
  return { sections: out, notes };
}

export function enabledOps(strategy: CamStrategy, side: 'back' | 'front' | 'jig' | 'side') {
  const setup = strategy.setups.find((s) => s.side === side);
  if (!setup) throw new Error(`cam-strategy.json has no ${side} setup`);
  return { setup, ops: setup.operations.filter((o) => o.enabled) };
}

function wcsNote(config: CamConfig): string {
  return `${config.wcs.workOffset}: X0 Y0 = fixture corner (bass side at the body end), Z0 = fixture top`;
}

/**
 * Backside program: B1 facing, B2 index pin holes, B3 rough contour (§8.5–8.6). Without index pins
 * (iteration 19) only B1 runs.
 */
export function buildBacksideProgram(
  params: FretboardParams,
  geometry: FretboardGeometry,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamOptions = {},
): CamResult {
  const { setup, ops: enabled } = enabledOps(strategy, 'back');
  const pins = boardPins(geometry, config);
  const withPins = pins.mode !== 'none';
  // Without index pins the backside only faces the glue face: no pin holes and no contour.
  const ops = withPins ? enabled : enabled.filter((op) => op.geometry === 'stock');
  const issues = fixtureIssues(geometry, config);
  const target = frontStockTop(geometry, config);
  const blank = config.stock.blankThickness;
  const plan = planBacksideFacing({
    blankThickness: blank,
    finishedThickness: geometry.maxCrownThickness,
    backsideAllowance: config.stock.backsideAllowance,
    maxStepdown: config.material.facingMaxStepdown,
    finishingStepdown: config.material.facingFinishingStepdown,
  });
  if (!plan.ok) issues.push({ code: 'blankTooThin', values: { blank, required: target } });

  const pr = pins.diameter / 2;
  for (const pin of pins.positions) {
    const hw = Math.min(halfWidthAt(params, pin.y - pr), halfWidthAt(params, pin.y + pr));
    if (pin.y - pr < geometry.start || pin.y + pr > geometry.end || Math.abs(pin.x) + pr > hw) {
      issues.push({ code: 'pinOutsideBoard', values: { x: pin.x, y: pin.y } });
    }
  }
  const pinOp = ops.find((op) => op.geometry === 'indexPins');
  if (withPins && pinOp) {
    const tool = toolByNumber(holeOperation(pinOp, pins).tool, strategy);
    if (tool.diameter > pins.diameter + 1e-9) {
      issues.push({
        code: 'toolWiderThanPin',
        values: { tool: tool.diameter, pin: pins.diameter, number: tool.number },
      });
    }
  }
  if (withPins && pins.depth >= params.thickness) {
    issues.push({
      code: 'pinHoleTooDeep',
      values: { depth: pins.depth, thickness: params.thickness },
    });
  }
  if (issues.length > 0 || !plan.ok) return { ok: false, issues };

  const stock = stockRect(geometry, config);
  const mirrored = geometry.outline.map((pt) => boardToMachine({ ...pt, z: 0 }, 'back', 0, config));
  const holes = pins.positions.map((pt) => boardToMachine({ ...pt, z: 0 }, 'back', 0, config));

  const rawSections = ops.map((op) => {
    const tool = toolByNumber(op.tool, strategy);
    switch (op.geometry) {
      case 'stock':
        return section(
          op,
          strategy,
          facingMoves(op, tool, strategy, stock, blank, plan.plan.levels),
        );
      case 'indexPins': {
        const holeOp = holeOperation(op, pins);
        const spec = holeSpec(holeOp, pins, strategy, config);
        const moves = holeMoves(holeOp, strategy, holes, target, target - pins.depth, spec);
        return section(holeOp, strategy, moves);
      }
      case 'outline':
        return section(op, strategy, roughContourMoves(op, tool, strategy, mirrored, target));
      default:
        throw new Error(`backside operation ${op.id}: geometry ${op.geometry} is not supported`);
    }
  });

  const { sections, notes: feedNotes } = capFeeds(rawSections, config.machine.maxCuttingFeedrate);
  return {
    ok: true,
    program: {
      programNumber: config.wcs.programNumber,
      workOffset: config.wcs.workOffset,
      comment: `Fretboard Designer - ${params.instrumentType} ${scaleComment(params)} - ${setup.name}`,
      notes: [
        `FIXTURE: ${config.fixture.name}`,
        'SETUP: blank on the fixture, GLUE FACE UP (playing side down)',
        `Blank at least ${fmt(stock.xMax - stock.xMin)} x ${fmt(stock.yMax - stock.yMin)} x ${fmt(blank)} mm, ` +
          `centred on X${fmt(config.fixture.nut.x)}, nut end at Y${fmt(config.fixture.nut.y)}`,
        wcsNote(config),
        `Glue face is faced to Z${fmt(target)} (crown ${fmt(geometry.maxCrownThickness)} + allowance ${fmt(config.stock.backsideAllowance)})`,
        withPins
          ? 'NEXT: flip about the centerline, glue face down onto the index pins, run the frontside program'
          : 'NO INDEX PINS: glue face faced only (no pin holes, no contour); NEXT: flip and register the board without pins',
        ...feedNotes,
      ],
      sections,
    },
  };
}

/**
 * Outline of the front stock in machine coordinates: the board outline offset by the radial stock
 * left by the backside rough contour, or the blank rectangle if that operation is disabled.
 */
export function frontStockOutline(
  geometry: FretboardGeometry,
  strategy: CamStrategy = CAM_STRATEGY,
  config: CamConfig = CAM_CONFIG,
): Point2[] {
  const rough = enabledOps(strategy, 'back').ops.find((o) => o.geometry === 'outline');
  if (!rough) {
    const r = stockRect(geometry, config);
    return [
      { x: r.xMin, y: r.yMin },
      { x: r.xMax, y: r.yMin },
      { x: r.xMax, y: r.yMax },
      { x: r.xMin, y: r.yMax },
    ];
  }
  return offsetConvex(geometry.outline, rough.stockToLeave.radial).map((pt) => {
    const q = boardToMachine({ ...pt, z: 0 }, 'front', 0, config);
    return { x: q.x, y: q.y };
  });
}

export function boundingRect(pts: Point2[]): Rect {
  return {
    xMin: Math.min(...pts.map((p) => p.x)),
    xMax: Math.max(...pts.map((p) => p.x)),
    yMin: Math.min(...pts.map((p) => p.y)),
    yMax: Math.max(...pts.map((p) => p.y)),
  };
}

/** True if the operation applies to this board (flat or radiused). */
export function appliesTo(op: CamOperation, params: FretboardParams): boolean {
  const flat = radiusAt(params, 0) === null;
  return op.when === 'always' || op.when === (flat ? 'flat' : 'radiused');
}

const EDGES = ['edgeNut', 'edgeTreble', 'edgeBodyEnd', 'edgeBass'] as const;
const isEdge = (g: string): g is Edge => (EDGES as readonly string[]).includes(g);

/**
 * Frontside program (§8.10): F1 surfacing (face mill on flat boards, ball end mill on radiused
 * ones), F2 fret slots (with the zero-fret slot), F7 nut slot (iteration 16, only with a nut slot),
 * F3–F6 outline contours down to the fixture top plus `bottomOffset`.
 */
export function buildFrontsideProgram(
  params: FretboardParams,
  geometry: FretboardGeometry,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamOptions = {},
): CamResult {
  const { setup, ops: enabled } = enabledOps(strategy, 'front');
  // A fretless board without fret lines has no slots: F2 is skipped, the rest still runs. F7 runs
  // only with a nut slot.
  const ops = enabled.filter(
    (o) =>
      appliesTo(o, params) &&
      (o.geometry !== 'fretSlots' || geometry.slots.length > 0) &&
      (o.geometry !== 'nutSlot' || geometry.nutSlot !== null),
  );

  const issues = fixtureIssues(geometry, config);
  const slotOp = ops.find((o) => o.geometry === 'fretSlots');
  if (slotOp) {
    const tool = toolByNumber(slotOp.tool, strategy);
    const slot = geometry.slots[0];
    if (slot && tool.diameter > slot.width + 1e-9) {
      issues.push({
        code: 'toolWiderThanSlot',
        values: { tool: tool.diameter, slot: slot.width, number: tool.number },
      });
    }
    // The zero-fret slot may be deeper than the others.
    const depth = Math.max(...geometry.slots.map((s) => s.depth));
    if (slot && depth > tool.fluteLength) {
      issues.push({
        code: 'slotDeeperThanFlute',
        values: { depth, flute: tool.fluteLength, number: tool.number },
      });
    }
  }
  const nutOp = ops.find((o) => o.geometry === 'nutSlot');
  if (nutOp && geometry.nutSlot) {
    const tool = toolByNumber(nutOp.tool, strategy);
    const depth = nutSlotTop(params, geometry.nutSlot) - geometry.nutSlot.bottomZ;
    if (depth > tool.fluteLength) {
      issues.push({
        code: 'slotDeeperThanFlute',
        values: { depth, flute: tool.fluteLength, number: tool.number },
      });
    }
  }
  if (issues.length > 0) return { ok: false, issues };

  const stockTop = frontStockTop(geometry, config);
  const stock = boundingRect(frontStockOutline(geometry, strategy, config));
  const rawSections = ops.map((op) => {
    const tool = toolByNumber(op.tool, strategy);
    if (op.geometry === 'surface') {
      if (op.strategy === 'face') {
        const stepdown = typeof op.depth.stepdown === 'number' ? op.depth.stepdown : Infinity;
        const levels = depthLevels(stockTop, params.thickness, stepdown, op.depth.even);
        return section(op, strategy, facingMoves(op, tool, strategy, stock, stockTop, levels));
      }
      return section(
        op,
        strategy,
        radiusSurfacingMoves(params, geometry.outline, op, tool, strategy, config, stockTop),
      );
    }
    if (op.geometry === 'fretSlots') {
      const moves = fretSlotMoves({
        params,
        slots: geometry.slots,
        op,
        tool,
        strategy,
        config,
        stockTop,
      });
      return section(op, strategy, moves);
    }
    if (op.geometry === 'nutSlot' && geometry.nutSlot) {
      return section(
        op,
        strategy,
        nutSlotMoves(params, geometry.nutSlot, op, tool, strategy, config, stockTop),
      );
    }
    if (isEdge(op.geometry)) {
      if (op.depth.bottom !== 'fixtureTop') {
        throw new Error(`frontside operation ${op.id}: contours must go to the fixture top`);
      }
      const segment = edgeSegment(geometry.outline, op.geometry, config);
      const bottom = op.depth.bottomOffset;
      return section(op, strategy, edgeContourMoves(op, tool, strategy, segment, stockTop, bottom));
    }
    throw new Error(`frontside operation ${op.id}: geometry ${op.geometry} is not supported`);
  });

  const { sections, notes: feedNotes } = capFeeds(rawSections, config.machine.maxCuttingFeedrate);
  return {
    ok: true,
    program: {
      programNumber: config.wcs.programNumber,
      workOffset: config.wcs.workOffset,
      comment: `Fretboard Designer - ${params.instrumentType} ${scaleComment(params)} - ${setup.name}`,
      notes: [
        `FIXTURE: ${config.fixture.name}`,
        ...frontsidePinNotes(params, geometry, config),
        `Stock top Z${fmt(stockTop)}, nut end at Y${fmt(config.fixture.nut.y)}, centerline X${fmt(config.fixture.nut.x)}`,
        wcsNote(config),
        `Surface: ${radiusAt(params, 0) === null ? 'flat, faced' : 'radius, ball end mill'} to edge thickness Z${fmt(params.thickness)}`,
        config.pins.pinMode === 'none'
          ? 'Contours cut through the board: secure it (double-sided tape, vacuum) before running them'
          : 'Contours cut through the board: secure it (index pins, double-sided tape) before running them',
        ...feedNotes,
      ],
      sections,
    },
  };
}

/**
 * The setup notes on the index pins for the frontside (iteration 19): how the board is registered,
 * the fixture holes that custom pins need, and pin holes too close to a fret slot (a warning; the
 * program is still written).
 */
function frontsidePinNotes(
  params: FretboardParams,
  geometry: FretboardGeometry,
  config: CamConfig,
): string[] {
  const pins = boardPins(geometry, config);
  if (pins.mode === 'none') {
    return ['SETUP: board GLUE FACE DOWN, NOT registered by index pins: align it by other means'];
  }
  const notes = ['SETUP: board GLUE FACE DOWN on the index pins (after the backside program)'];
  if (pins.mode === 'grid') {
    const holes = config.pins.pinGrid
      .map((p) => gridToMachine(config.fixture, p))
      .map((pt) => `X${fmt(pt.x)} Y${fmt(pt.y)}`)
      .join(', ');
    notes.push(
      `GRID INDEX PINS: ${fmt(pins.diameter)} mm pins in the fixture's grid holes at ${holes}`,
    );
  } else if (pins.mode !== 'default') {
    const holes = pins.positions
      .map((pt) => boardToMachine({ ...pt, z: 0 }, 'front', 0, config))
      .map((pt) => `X${fmt(pt.x)} Y${fmt(pt.y)}`)
      .join(', ');
    notes.push(`CUSTOM INDEX PINS: the fixture needs ${fmt(pins.diameter)} mm holes at ${holes}`);
  }
  for (const w of pinSlotWarnings(params, geometry, pins)) {
    notes.push(
      w.wood <= 0
        ? `WARNING: fret slot ${w.fret} cuts ${fmt(-w.wood)} mm into the hole of index pin ${w.pin + 1}: the slot cutter reaches the pin`
        : `WARNING: index pin ${w.pin + 1} leaves only ${fmt(w.wood)} mm of wood below fret slot ${w.fret}`,
    );
  }
  return notes;
}

/** The scale in the program comment: `645mm`, or bass-treble on a multiscale board (iteration 22). */
export function scaleComment(p: FretboardParams): string {
  return p.multiscale ? `${p.scaleBass}-${p.scaleTreble}mm` : `${p.scaleLength}mm`;
}
