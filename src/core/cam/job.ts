import { CAM_CONFIG, type CamConfig } from '../../config/cam';
import { CAM_STRATEGY, toolByNumber, type CamStrategy } from '../../config/camStrategy';
import type { FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import { fretSlotMoves } from './ops/fretSlots';
import type { CamIssue, CamProgram, Move } from './toolpath';

export type CamResult = { ok: true; program: CamProgram } | { ok: false; issues: CamIssue[] };

export interface CamOptions {
  strategy?: CamStrategy;
  config?: CamConfig;
}

/** Board-space Z of the frontside stock top: crown plus the backside allowance (§8.6). */
export function frontStockTop(geometry: FretboardGeometry, config: CamConfig = CAM_CONFIG): number {
  return geometry.maxCrownThickness + config.stock.backsideAllowance;
}

/** Checks that do not depend on a specific operation. */
export function fixtureIssues(geometry: FretboardGeometry, config: CamConfig): CamIssue[] {
  const { nut, sizeX } = config.fixture;
  const maxHalfWidth = Math.max(...geometry.outline.map((pt) => Math.abs(pt.x)));
  const fits =
    nut.y - geometry.length >= 0 && nut.x - maxHalfWidth >= 0 && nut.x + maxHalfWidth <= sizeX;
  return fits
    ? []
    : [{ code: 'boardExceedsFixture', values: { length: geometry.length, maxLength: nut.y } }];
}

function zMin(moves: Move[]): number {
  return Math.min(...moves.flatMap((m) => (m.type === 'feed' ? [m.z] : [])));
}

/** Frontside fret slot program (operation F2). */
export function buildFretSlotProgram(
  params: FretboardParams,
  geometry: FretboardGeometry,
  { strategy = CAM_STRATEGY, config = CAM_CONFIG }: CamOptions = {},
): CamResult {
  const setup = strategy.setups.find((s) => s.side === 'front');
  const op = setup?.operations.find((o) => o.geometry === 'fretSlots' && o.enabled);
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

  const moves = fretSlotMoves({
    params,
    slots: geometry.slots,
    op,
    tool,
    strategy,
    config,
    stockTop: frontStockTop(geometry, config),
  });
  return {
    ok: true,
    program: {
      programNumber: config.wcs.programNumber,
      workOffset: config.wcs.workOffset,
      comment: `Fretboard Designer - ${params.instrumentType} ${params.scaleLength}mm - ${setup!.name}`,
      sections: [
        { id: op.id, name: op.name, tool, spindleRpm: tool.spindleRpm, zMin: zMin(moves), moves },
      ],
    },
  };
}
