import type { CamConfig } from '../../../config/cam';
import { boardToMachine } from '../../../config/cam';
import type { CamOperation, CamStrategy, CamTool } from '../../../config/camStrategy';
import type { FretboardParams } from '../../params';
import { edgeX, lineY } from '../../geometry/fan';
import { halfWidthAt } from '../../geometry/outline';
import type { Slot } from '../../geometry/slots';
import { radiusAt, surfaceZ } from '../../geometry/surface';
import type { Move } from '../toolpath';

/**
 * Fret slots (operation F2), see docs/design.md §8.5–8.6.
 *
 * - The slot bottom keeps a constant depth below the radiused surface.
 * - Depth is cut in equal levels of at most min(stepdown, ramp.maxStepdown). The depth below the
 *   surface grows along the path at no more than the ramp angle ("profile ramp"), so the tool
 *   never plunges into material. Levels alternate direction; a final pass in the opposite
 *   direction at full depth cleans up the last ramp.
 * - A tool narrower than the slot makes several lateral passes, each cut over the full depth.
 * - Blind slots: the tool stays inside [xMin, xMax]. Through slots: the tool runs out past both
 *   edges by its radius plus `RUN_OUT`.
 * - Fanned frets (iteration 22): the passes follow the slanted slot line y = y + slope · x; lateral
 *   offsets are across the slot, run-out and ramp lengths along it.
 */
export const RUN_OUT = 1;
const EPS = 1e-9;

export interface FretSlotContext {
  params: FretboardParams;
  slots: Slot[];
  op: CamOperation;
  tool: CamTool;
  strategy: CamStrategy;
  config: CamConfig;
  /** Board-space Z of the front stock top (crown + backside allowance). */
  stockTop: number;
}

interface PathPoint {
  /** Board coordinates. */
  x: number;
  y: number;
  /** Depth below the surface. */
  depth: number;
  /** Feed of the move that ends at this point. */
  feed: number;
}

/** Lateral offsets (in y) of the tool centre within a slot. */
export function lateralOffsets(slotWidth: number, toolDiameter: number): number[] {
  const free = slotWidth - toolDiameter;
  if (free <= EPS) return [0];
  const n = Math.ceil(free / (toolDiameter / 2) - EPS) + 1;
  return Array.from({ length: n }, (_, i) => -free / 2 + (free * i) / (n - 1));
}

/**
 * Samples along x so the chord error on the radius stays below `tolerance`; `stretch` is the path
 * length per unit of x (> 1 on a slanted slot).
 */
function sampleXs(
  x0: number,
  x1: number,
  radius: number | null,
  tolerance: number,
  stretch = 1,
): number[] {
  const len = Math.abs(x1 - x0) * stretch;
  const maxSeg = radius === null ? len : Math.min(5, Math.sqrt(8 * radius * tolerance));
  const n = Math.max(1, Math.ceil(len / maxSeg - EPS));
  return Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n);
}

/** Number of equal depth levels for a slot. */
export function levelCount(
  depth: number,
  maxStep: number,
  pathLength: number,
  rampAngleDeg: number,
) {
  const perRamp = pathLength * Math.tan((rampAngleDeg * Math.PI) / 180);
  return Math.max(1, Math.ceil(depth / maxStep - EPS), Math.ceil(depth / perRamp - EPS));
}

export function fretSlotMoves(ctx: FretSlotContext): Move[] {
  const { params: p, op, tool, strategy, config } = ctx;
  const r = tool.diameter / 2;
  const ramp = op.entry.ramp;
  const angle = ramp?.angle ?? 90;
  const maxStep = Math.min(
    typeof op.depth.stepdown === 'number' ? op.depth.stepdown : Infinity,
    ramp?.maxStepdown ?? Infinity,
  );
  const cutFeed = op.feeds.cutting ?? 0;
  const rampFeed = op.feeds.ramp ?? cutFeed;
  const plungeFeed = op.feeds.plunge ?? cutFeed;
  const retractZ =
    ctx.stockTop + (op.heights?.retractAboveStock ?? strategy.defaults.retractAboveStock);
  const clearanceZ = retractZ + strategy.defaults.clearanceAboveRetract;
  const feedAbove = op.heights?.feedHeightAboveTop ?? strategy.defaults.feedHeightAboveTop;
  const tolerance = strategy.defaults.tolerance;

  const toMachine = (x: number, y: number, z: number) =>
    boardToMachine({ x, y, z }, 'front', 0, config);
  const moves: Move[] = [];
  let current: { x: number; y: number } | null = null;

  for (const slot of ctx.slots) {
    // Path length per unit of x along the (possibly slanted) slot.
    const k = Math.hypot(1, slot.slope);
    const reach = (slot.blind ? -r : r + RUN_OUT) / k;
    const xA = slot.xMin - reach;
    const xB = slot.xMax + reach;
    // Surface at the actual pass position (lateral passes sit slightly off the slot centre).
    const surfaceAt = (x: number, y: number) => {
      const h = halfWidthAt(p, y);
      return surfaceZ(p, Math.max(-h, Math.min(h, x)), y);
    };
    const samples = sampleXs(xA, xB, radiusAt(p, slot.y), tolerance, k);
    const pathLength = (xB - xA) * k;
    const n = levelCount(slot.depth, maxStep, pathLength, angle);
    const step = slot.depth / n;
    const rampLength = step / Math.tan((angle * Math.PI) / 180);

    moves.push({ type: 'comment', text: `${slot.kind === 'fret' ? 'Fret' : 'Line'} ${slot.fret}` });
    for (const offset of lateralOffsets(slot.width, tool.diameter)) {
      const line = { y: slot.y + offset * k, slope: slot.slope };
      const yAt = (x: number) => lineY(line, x);
      // Through slots: the board edges are sample points, so the bottom is exact where it exits.
      const xs = [...samples, ...(slot.blind ? [] : [edgeX(p, line, -1), edgeX(p, line, 1)])]
        .sort((u, v) => u - v)
        .filter((x, i, all) => i === 0 || x - all[i - 1]! > 1e-6);
      // Start at the end nearer to the previous slot to shorten the rapid.
      const startA = current === null || Math.abs(current.x - xA) <= Math.abs(current.x - xB);
      const path: PathPoint[] = [];
      const pass = (forward: boolean, depthAt: (s: number) => number, skipFirst: boolean) => {
        const xsDir = forward ? xs : [...xs].reverse();
        const x0 = xsDir[0]!;
        let prev = 0;
        xsDir.forEach((x, i) => {
          const sv = Math.abs(x - x0) * k;
          // A move is a ramp move if it starts before the ramp end. Ending the ramp at the next
          // sample instead of exactly at the ramp length only makes it shallower.
          if (i > 0 || !skipFirst) {
            path.push({
              x,
              y: yAt(x),
              depth: depthAt(sv),
              feed: prev < rampLength - EPS ? rampFeed : cutFeed,
            });
          }
          prev = sv;
        });
      };
      for (let k = 1; k <= n; k++) {
        const d0 = (k - 1) * step;
        pass((k % 2 === 1) === startA, (sv) => d0 + Math.min(1, sv / rampLength) * step, k > 1);
      }
      // Clean-up pass at full depth over the last ramp, in the opposite direction.
      pass((n % 2 === 0) === startA, () => slot.depth, true);

      const first = path[0]!;
      const start = toMachine(first.x, first.y, surfaceAt(first.x, first.y));
      moves.push({ type: 'rapid', z: current === null ? clearanceZ : retractZ });
      moves.push({ type: 'rapid', x: start.x, y: start.y });
      moves.push({ type: 'rapid', z: start.z + feedAbove });
      moves.push({ type: 'feed', ...start, feed: plungeFeed });
      for (const pt of path.slice(1)) {
        moves.push({
          type: 'feed',
          ...toMachine(pt.x, pt.y, surfaceAt(pt.x, pt.y) - pt.depth),
          feed: pt.feed,
        });
      }
      moves.push({ type: 'rapid', z: retractZ });
      const last = path[path.length - 1]!;
      current = { x: last.x, y: last.y };
    }
  }
  moves.push({ type: 'rapid', z: clearanceZ });
  return moves;
}
