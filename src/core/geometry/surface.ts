import type { FretboardParams } from '../params';
import { boardEnd, boardStart, halfWidthAt, twelfthFretY } from './outline';

/**
 * Fingerboard radius at position y, interpolated linearly between the nut and the 12th fret and
 * extrapolated beyond (conical compound radius). Returns `null` for a flat board.
 * A mix of flat and radiused is rejected by validation; here it is treated as flat.
 */
export function radiusAt(p: FretboardParams, y: number): number | null {
  if (p.radiusAtNut === null || p.radiusAt12 === null) return null;
  return p.radiusAtNut + ((p.radiusAt12 - p.radiusAtNut) * y) / twelfthFretY(p);
}

/** Height of a circular arc of radius R over a half-chord h: s = R − √(R² − h²). Flat (null) → 0. */
export function sagitta(radius: number | null, halfChord: number): number {
  if (radius === null) return 0;
  return radius - Math.sqrt(radius * radius - halfChord * halfChord);
}

/** Crown rise above the edges at position y. */
export function crownRiseAt(p: FretboardParams, y: number): number {
  return sagitta(radiusAt(p, y), halfWidthAt(p, y));
}

/** Total thickness on the centerline at position y: edge thickness + crown rise. */
export function crownThicknessAt(p: FretboardParams, y: number): number {
  return p.thickness + crownRiseAt(p, y);
}

/**
 * Top surface height: z(x, y) = T + s(y) − (R(y) − √(R(y)² − x²)).
 * At the edges (x = ±hw(y)) this is exactly the edge thickness T.
 */
export function surfaceZ(p: FretboardParams, x: number, y: number): number {
  const r = radiusAt(p, y);
  return p.thickness + crownRiseAt(p, y) - sagitta(r, x);
}

/**
 * Maximum crown thickness over the whole board. The crown rise is not necessarily monotonic in y
 * (radius and width both change), so sample densely, and include both ends.
 */
export function maxCrownThickness(p: FretboardParams, samples = 200): number {
  const y0 = boardStart(p);
  const yEnd = boardEnd(p);
  let max = -Infinity;
  for (let i = 0; i <= samples; i++) {
    max = Math.max(max, crownThicknessAt(p, y0 + ((yEnd - y0) * i) / samples));
  }
  return max;
}
