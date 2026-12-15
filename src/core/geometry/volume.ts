import type { FretboardParams } from '../params';
import { boardEnd, boardStart, halfWidthAt } from './outline';
import { nutSlot } from './nut';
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

/** ∫ f(y) dy over [a, b] with Simpson's rule (`steps` even). */
function simpson(f: (y: number) => number, a: number, b: number, steps: number): number {
  const h = (b - a) / steps;
  let sum = f(a) + f(b);
  for (let i = 1; i < steps; i++) sum += (i % 2 === 1 ? 4 : 2) * f(a + i * h);
  return (sum * h) / 3;
}

/**
 * Volume of the finished board in mm³: the section area integrated along the length (Simpson's rule),
 * minus the slot volumes (depth × footprint, since slot bottoms follow the surface) and the nut slot
 * (the section above its flat bottom).
 */
export function boardVolume(p: FretboardParams, steps = 2000): number {
  const solid = simpson((y) => sectionArea(p, y), boardStart(p), boardEnd(p), steps);
  const removed = slots(p).reduce((acc, s) => acc + s.depth * s.width * (s.xMax - s.xMin), 0);
  const nut = nutSlot(p);
  const rebate = nut
    ? simpson(
        (y) => sectionArea(p, y) - 2 * halfWidthAt(p, y) * nut.bottomZ,
        nut.yStart,
        nut.yEnd,
        200,
      )
    : 0;
  return solid - removed - rebate;
}
