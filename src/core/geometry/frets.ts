import type { FretboardParams } from '../params';
import { edgePoint, fretLine } from './fan';
import { fretDistance } from './scale';
import type { Segment2 } from './types';

export { fretDistance };

export interface Fret {
  /** Fret number, 1…N. */
  number: number;
  /** Where the fret crosses the centerline (Y). */
  y: number;
  /** dy/dx of the fret line; 0 = perpendicular (always on a single-scale board, iteration 22). */
  slope: number;
  /** The fret line from bass edge (a) to treble edge (b). */
  line: Segment2;
}

export function frets(p: FretboardParams): Fret[] {
  return Array.from({ length: p.fretCount }, (_, i) => {
    const n = i + 1;
    const l = fretLine(p, n);
    return {
      number: n,
      y: l.y,
      slope: l.slope,
      line: { a: edgePoint(p, l, -1), b: edgePoint(p, l, 1) },
    };
  });
}
