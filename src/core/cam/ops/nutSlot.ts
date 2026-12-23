import type { CamConfig } from '../../../config/cam';
import { boardToMachine } from '../../../config/cam';
import type { CamOperation, CamStrategy, CamTool } from '../../../config/camStrategy';
import type { NutSlot } from '../../geometry/nut';
import { edgeX } from '../../geometry/fan';
import { crownThicknessAt } from '../../geometry/surface';
import type { FretboardParams } from '../../params';
import type { Move } from '../toolpath';
import { heights, levelsWithFinish } from './common';

/**
 * F7 nut slot (iteration 16, docs/design.md §8.10): clears the nut slot with a flat end mill. Per Z
 * level (stepdown, then a thin finishing level at the bottom), zigzag passes run across the board
 * (along X) from the head side to the nut's front face, where the last pass leaves the wall. An
 * open slot starts with the tool centre on the head end; with an extension before the slot, the
 * first pass leaves its head-side wall. Passes reach `extension` + tool radius beyond the widest board edge, so plunges and
 * the steps between passes happen outside the stock. On a fanned board (iteration 22) the walls and
 * passes are parallel to the nut; distances across them (radius, stepover) are kept perpendicular.
 */
export function nutSlotMoves(
  p: FretboardParams,
  slot: NutSlot,
  op: CamOperation,
  tool: CamTool,
  strategy: CamStrategy,
  config: CamConfig,
  stockTop: number,
): Move[] {
  const h = heights(op, strategy, stockTop);
  const r = tool.diameter / 2;
  const top = nutSlotTop(p, slot);
  const stepdown = typeof op.depth.stepdown === 'number' ? op.depth.stepdown : top - slot.bottomZ;
  const levels = levelsWithFinish(
    top,
    slot.bottomZ,
    stepdown,
    op.depth.finishingStepdown ?? 0,
    op.depth.even,
  );
  const s = slot.slope;
  // Distances across the slot become this much longer along Y.
  const k = Math.hypot(1, s);
  const hw = Math.max(
    ...[slot.yStart, slot.yEnd].flatMap((y) =>
      [-1, 1].map((side) => Math.abs(edgeX(p, { y, slope: s }, side as -1 | 1))),
    ),
  );
  const xOut = hw + (op.extension ?? 0) + r;
  // Tool centres (centreline crossings of the passes) from the head side to one radius before the front face.
  const yFirst = slot.headWall ? slot.yStart + r * k : slot.yStart;
  const yWall = slot.yEnd - r * k;
  const stepover = (op.stepover ?? r) * k;
  const n = Math.ceil((yWall - yFirst) / stepover - 1e-9);
  const ys =
    n <= 0 ? [yWall] : Array.from({ length: n + 1 }, (_, i) => yFirst + ((yWall - yFirst) * i) / n);
  const cut = op.feeds.cutting ?? 0;
  const plunge = op.feeds.plunge ?? cut;
  const to = (x: number, y: number, z: number) =>
    boardToMachine({ x, y: y + s * x, z }, 'front', 0, config);

  const moves: Move[] = [{ type: 'rapid', z: h.clearance }];
  levels.forEach((z, k) => {
    moves.push({ type: 'comment', text: `Level ${k + 1} of ${levels.length}: Z${z.toFixed(3)}` });
    if (k > 0) moves.push({ type: 'rapid', z: h.retract });
    const start = to(-xOut, ys[0]!, z);
    moves.push({ type: 'rapid', x: start.x, y: start.y });
    moves.push({ type: 'rapid', z: stockTop + h.feedAbove });
    moves.push({ type: 'feed', ...start, feed: plunge });
    ys.forEach((y, i) => {
      const [from, end] = i % 2 === 0 ? [-xOut, xOut] : [xOut, -xOut];
      if (i > 0) moves.push({ type: 'feed', ...to(from, y, z), feed: cut });
      moves.push({ type: 'feed', ...to(end, y, z), feed: cut });
    });
  });
  moves.push({ type: 'rapid', z: h.clearance });
  return moves;
}

/** Highest point of the surface over the nut slot: the crown at one of its ends. */
export function nutSlotTop(p: FretboardParams, slot: NutSlot): number {
  return Math.max(crownThicknessAt(p, slot.yStart), crownThicknessAt(p, slot.yEnd));
}
