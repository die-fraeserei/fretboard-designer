import { CAM_CONFIG, boardToMachine, indexPinsOnBoard, type CamConfig } from '../../config/cam';
import {
  CAM_STRATEGY,
  toolByNumber,
  type CamOperation,
  type CamStrategy,
} from '../../config/camStrategy';
import type { FretboardGeometry } from '../fretboard';
import { halfWidthAt } from '../geometry/outline';
import type { FretboardParams } from '../params';
import { planBacksideFacing } from './facing';
import { facingMoves, pinHoleMoves, roughContourMoves, type Rect } from './ops/backside';
import { fretSlotMoves } from './ops/fretSlots';
import type { CamIssue, CamProgram, Move, ToolpathSection } from './toolpath';

export type CamResult = { ok: true; program: CamProgram } | { ok: false; issues: CamIssue[] };

export interface CamOptions {
  strategy?: CamStrategy;
  config?: CamConfig;
}

const fmt = (v: number) => `${Number(v.toFixed(3))}`;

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
    yMin: nut.y - geometry.length - m,
    yMax: nut.y + m,
  };
}

/** Checks that do not depend on a specific operation. */
export function fixtureIssues(geometry: FretboardGeometry, config: CamConfig): CamIssue[] {
  const { nut, sizeX } = config.fixture;
  const hw = maxHalfWidth(geometry);
  const fits = nut.y - geometry.length >= 0 && nut.x - hw >= 0 && nut.x + hw <= sizeX;
  return fits
    ? []
    : [{ code: 'boardExceedsFixture', values: { length: geometry.length, maxLength: nut.y } }];
}

function zMin(moves: Move[]): number {
  return Math.min(...moves.flatMap((m) => (m.type === 'feed' ? [m.z] : [])));
}

function section(op: CamOperation, strategy: CamStrategy, moves: Move[]): ToolpathSection {
  const tool = toolByNumber(op.tool, strategy);
  return { id: op.id, name: op.name, tool, spindleRpm: tool.spindleRpm, zMin: zMin(moves), moves };
}

function enabledOps(strategy: CamStrategy, side: 'back' | 'front') {
  const setup = strategy.setups.find((s) => s.side === side);
  if (!setup) throw new Error(`cam-strategy.json has no ${side} setup`);
  return { setup, ops: setup.operations.filter((o) => o.enabled) };
}

function wcsNote(config: CamConfig): string {
  return `${config.wcs.workOffset}: X0 Y0 = fixture corner (bass side at the body end), Z0 = fixture top`;
}

/** Backside program: B1 facing, B2 index pin holes, B3 rough contour (§8.5–8.6). */
export function buildBacksideProgram(
  params: FretboardParams,
  geometry: FretboardGeometry,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamOptions = {},
): CamResult {
  const { setup, ops } = enabledOps(strategy, 'back');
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

  const pins = config.fixture.indexPins;
  const pr = pins.diameter / 2;
  for (const pin of indexPinsOnBoard(config)) {
    const hw = Math.min(halfWidthAt(params, pin.y - pr), halfWidthAt(params, pin.y + pr));
    if (pin.y - pr < 0 || pin.y + pr > geometry.length || Math.abs(pin.x) + pr > hw) {
      issues.push({ code: 'pinOutsideBoard', values: { x: pin.x, y: pin.y } });
    }
  }
  if (pins.depthInBoard >= params.thickness) {
    issues.push({
      code: 'pinHoleTooDeep',
      values: { depth: pins.depthInBoard, thickness: params.thickness },
    });
  }
  if (issues.length > 0 || !plan.ok) return { ok: false, issues };

  const stock = stockRect(geometry, config);
  const mirrored = geometry.outline.map((pt) => boardToMachine({ ...pt, z: 0 }, 'back', 0, config));
  const holes = indexPinsOnBoard(config).map((pt) =>
    boardToMachine({ ...pt, z: 0 }, 'back', 0, config),
  );

  const sections = ops.map((op) => {
    const tool = toolByNumber(op.tool, strategy);
    switch (op.geometry) {
      case 'stock':
        return section(
          op,
          strategy,
          facingMoves(op, tool, strategy, stock, blank, plan.plan.levels),
        );
      case 'indexPins':
        return section(op, strategy, pinHoleMoves(op, strategy, holes, target, pins.depthInBoard));
      case 'outline':
        return section(op, strategy, roughContourMoves(op, tool, strategy, mirrored, target));
      default:
        throw new Error(`backside operation ${op.id}: geometry ${op.geometry} is not supported`);
    }
  });

  return {
    ok: true,
    program: {
      programNumber: config.wcs.programNumber,
      workOffset: config.wcs.workOffset,
      comment: `Fretboard Designer - ${params.instrumentType} ${params.scaleLength}mm - ${setup.name}`,
      notes: [
        'SETUP: blank on the fixture, GLUE FACE UP (playing side down)',
        `Blank at least ${fmt(stock.xMax - stock.xMin)} x ${fmt(stock.yMax - stock.yMin)} x ${fmt(blank)} mm, ` +
          `centred on X${fmt(config.fixture.nut.x)}, nut end at Y${fmt(config.fixture.nut.y)}`,
        wcsNote(config),
        `Glue face is faced to Z${fmt(target)} (crown ${fmt(geometry.maxCrownThickness)} + allowance ${fmt(config.stock.backsideAllowance)})`,
        'NEXT: flip about the centerline, glue face down onto the index pins, run the frontside program',
      ],
      sections,
    },
  };
}

/** Frontside fret slot program (operation F2). */
export function buildFretSlotProgram(
  params: FretboardParams,
  geometry: FretboardGeometry,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamOptions = {},
): CamResult {
  const { setup, ops } = enabledOps(strategy, 'front');
  const op = ops.find((o) => o.geometry === 'fretSlots');
  if (!op) throw new Error('cam-strategy.json has no enabled fret slot operation');
  const tool = toolByNumber(op.tool, strategy);

  const issues = fixtureIssues(geometry, config);
  if (geometry.slots.length === 0) issues.push({ code: 'noSlots' });
  const slot = geometry.slots[0];
  if (slot && tool.diameter > slot.width + 1e-9) {
    issues.push({
      code: 'toolWiderThanSlot',
      values: { tool: tool.diameter, slot: slot.width, number: tool.number },
    });
  }
  if (slot && slot.depth > tool.fluteLength) {
    issues.push({
      code: 'slotDeeperThanFlute',
      values: { depth: slot.depth, flute: tool.fluteLength, number: tool.number },
    });
  }
  if (issues.length > 0) return { ok: false, issues };

  const stockTop = frontStockTop(geometry, config);
  const moves = fretSlotMoves({
    params,
    slots: geometry.slots,
    op,
    tool,
    strategy,
    config,
    stockTop,
  });
  return {
    ok: true,
    program: {
      programNumber: config.wcs.programNumber,
      workOffset: config.wcs.workOffset,
      comment: `Fretboard Designer - ${params.instrumentType} ${params.scaleLength}mm - ${setup.name}`,
      notes: [
        'SETUP: board GLUE FACE DOWN on the index pins (after the backside program)',
        `Stock top Z${fmt(stockTop)}, nut end at Y${fmt(config.fixture.nut.y)}, centerline X${fmt(config.fixture.nut.x)}`,
        wcsNote(config),
      ],
      sections: [section(op, strategy, moves)],
    },
  };
}
