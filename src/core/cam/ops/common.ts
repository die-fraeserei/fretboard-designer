import type { CamOperation, CamStrategy } from '../../../config/camStrategy';

/** Safe heights of an operation, all absolute Z (machine WCS). */
export interface Heights {
  retract: number;
  clearance: number;
  /** Rapid approach height above the material top. */
  feedAbove: number;
}

export function heights(op: CamOperation, strategy: CamStrategy, stockTop: number): Heights {
  const retract = stockTop + (op.heights?.retractAboveStock ?? strategy.defaults.retractAboveStock);
  return {
    retract,
    clearance: retract + strategy.defaults.clearanceAboveRetract,
    feedAbove: op.heights?.feedHeightAboveTop ?? strategy.defaults.feedHeightAboveTop,
  };
}

/**
 * Z levels from `top` (exclusive) down to `bottom` (inclusive), at most `stepdown` apart.
 * `even`: equal steps; otherwise full steps and a smaller last one.
 */
export function depthLevels(
  top: number,
  bottom: number,
  stepdown: number,
  even: boolean,
): number[] {
  const depth = top - bottom;
  if (depth <= 1e-9) return [bottom];
  const n = Math.max(1, Math.ceil(depth / stepdown - 1e-9));
  return Array.from({ length: n }, (_, i) =>
    i === n - 1 ? bottom : even ? top - (depth * (i + 1)) / n : top - stepdown * (i + 1),
  );
}

/**
 * Like `depthLevels`, with a last, thinner finishing level: roughing levels of at most `stepdown`
 * down to `finish` above the bottom, then the bottom. Without a finishing step (0), or if the depth
 * is not more than it, the result equals `depthLevels`.
 */
export function levelsWithFinish(
  top: number,
  bottom: number,
  stepdown: number,
  finish: number,
  even: boolean,
): number[] {
  if (!(finish > 0) || top - bottom <= finish + 1e-9) {
    return depthLevels(top, bottom, stepdown, even);
  }
  return [...depthLevels(top, bottom + finish, stepdown, even), bottom];
}
