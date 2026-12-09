import type { FretboardParams } from '../params';
import { halfWidthAt } from './outline';
import { fretDistance } from './scale';
import type { Segment2 } from './types';

export { fretDistance };

export interface Fret {
  /** Fret number, 1…N. */
  number: number;
  /** Position along the centerline (Y). */
  y: number;
  /**
   * The fret line from bass edge to treble edge. Stored as a segment (not just y) so fanned frets can be
   * supported later; for now it is perpendicular to the centerline.
   */
  line: Segment2;
}

export function frets(p: FretboardParams): Fret[] {
  return Array.from({ length: p.fretCount }, (_, i) => {
    const n = i + 1;
    const y = fretDistance(p.scaleLength, n);
    const hw = halfWidthAt(p, y);
    return { number: n, y, line: { a: { x: -hw, y }, b: { x: hw, y } } };
  });
}
