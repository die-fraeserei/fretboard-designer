import type { FretboardParams } from '../params';
import { boardLength, halfWidthAt } from './outline';
import { slots } from './slots';
import { crownRiseAt, radiusAt } from './surface';

/** ∫ z dx across the board at position y (exact for the circular arc). */
export function sectionArea(p: FretboardParams, y: number): number {
  const hw = halfWidthAt(p, y);
  const r = radiusAt(p, y);
  if (r === null) return 2 * hw * p.thickness;
  // z = T + s − R + √(R² − x²);  ∫_{−hw}^{hw} √(R² − x²) dx = hw·√(R² − hw²) + R²·asin(hw/R)
  const arc = hw * Math.sqrt(r * r - hw * hw) + r * r * Math.asin(hw / r);
  return 2 * hw * (p.thickness + crownRiseAt(p, y) - r) + arc;
}

/**
 * Volume of the finished board in mm³: the section area integrated along the length (Simpson's rule),
 * minus the slot volumes (depth × footprint, since slot bottoms follow the surface).
 */
export function boardVolume(p: FretboardParams, steps = 2000): number {
  const yEnd = boardLength(p);
  const h = yEnd / steps;
  let sum = sectionArea(p, 0) + sectionArea(p, yEnd);
  for (let i = 1; i < steps; i++) sum += (i % 2 === 1 ? 4 : 2) * sectionArea(p, i * h);
  const solid = (sum * h) / 3;
  const removed = slots(p).reduce((acc, s) => acc + s.depth * s.width * (s.xMax - s.xMin), 0);
  return solid - removed;
}
