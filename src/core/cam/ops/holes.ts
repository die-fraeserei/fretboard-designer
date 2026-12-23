import type { CamConfig } from '../../../config/cam';
import { toolByNumber, type CamOperation, type CamStrategy } from '../../../config/camStrategy';
import type { BoardPins } from '../../pins';
import type { Point2 } from '../../geometry/types';
import type { Move } from '../toolpath';
import { heights } from './common';

/** How a hole is cut when the tool is smaller than the hole (iteration 23). */
export interface HoleSpec {
  holeDiameter: number;
  toolDiameter: number;
  /** Helical bore: depth per turn and feed (mm/min). */
  helix: { stepdown: number; feed: number };
}

/**
 * The drilling operation for the pins of a job: Grid pins (iteration 23) use the grid's tool
 * instead of the operation's.
 */
export function holeOperation(op: CamOperation, pins: BoardPins): CamOperation {
  return pins.tool ? { ...op, tool: pins.tool.number } : op;
}

/** The hole spec of the pins for the (already resolved) drilling operation. */
export function holeSpec(
  op: CamOperation,
  pins: BoardPins,
  strategy: CamStrategy,
  config: CamConfig,
): HoleSpec {
  return {
    holeDiameter: pins.diameter,
    toolDiameter: toolByNumber(op.tool, strategy).diameter,
    helix: config.fixture.pinGrid.helix,
  };
}

/** The holes in machining order: from the nut end (high Y) towards the body, then by X. */
function ordered(holes: Point2[]): Point2[] {
  return [...holes].sort((a, b) => b.y - a.y || a.x - b.x);
}

/** Segments per turn of a circle of radius `r`, so the chord error stays within `tolerance`. */
function segmentsPerTurn(r: number, tolerance: number): number {
  const n = tolerance < r ? Math.ceil(Math.PI / Math.acos(1 - tolerance / r)) : 12;
  return Math.max(12, n);
}

/**
 * Index pin holes from `top` down to `bottom` (absolute Z). A tool as wide as the hole plunges
 * straight down (plain drilling, no canned cycle). A smaller tool bores the hole helically
 * (iteration 23): counter-clockwise (climb milling inside the hole with M3), at most
 * `helix.stepdown` per turn, then one full circle at the bottom and back to the centre.
 */
export function holeMoves(
  op: CamOperation,
  strategy: CamStrategy,
  holes: Point2[],
  top: number,
  bottom: number,
  spec?: HoleSpec,
): Move[] {
  const h = heights(op, strategy, top);
  const plunge = op.feeds.plunge ?? op.feeds.cutting ?? 0;
  const rh = spec ? (spec.holeDiameter - spec.toolDiameter) / 2 : 0;
  const moves: Move[] = [{ type: 'rapid', z: h.clearance }];
  for (const p of ordered(holes)) {
    if (rh <= 1e-9 || !spec) {
      moves.push({ type: 'rapid', x: p.x, y: p.y });
      moves.push({ type: 'rapid', z: top + h.feedAbove });
      moves.push({ type: 'feed', x: p.x, y: p.y, z: bottom, feed: plunge });
      moves.push({ type: 'rapid', z: top + h.feedAbove });
      continue;
    }
    const n = segmentsPerTurn(rh, strategy.defaults.tolerance);
    const turns = Math.max(1, Math.ceil((top - bottom) / spec.helix.stepdown - 1e-9));
    const at = (k: number, z: number): Move => {
      const a = (2 * Math.PI * k) / n;
      return {
        type: 'feed',
        x: p.x + rh * Math.cos(a),
        y: p.y + rh * Math.sin(a),
        z,
        feed: spec.helix.feed,
      };
    };
    moves.push({ type: 'rapid', x: p.x + rh, y: p.y });
    moves.push({ type: 'rapid', z: top + h.feedAbove });
    moves.push({ type: 'feed', x: p.x + rh, y: p.y, z: top, feed: plunge });
    for (let k = 1; k <= turns * n; k++) {
      moves.push(at(k, top - ((top - bottom) * k) / (turns * n)));
    }
    for (let k = 1; k <= n; k++) moves.push(at(k, bottom));
    moves.push({ type: 'feed', x: p.x, y: p.y, z: bottom, feed: spec.helix.feed });
    moves.push({ type: 'rapid', z: top + h.feedAbove });
  }
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}
