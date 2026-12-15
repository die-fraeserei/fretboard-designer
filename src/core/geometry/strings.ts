import type { FretboardParams } from '../params';
import { boardEnd, boardStart, halfWidthAt } from './outline';
import type { Segment2 } from './types';

export interface OuterStrings {
  bass: Segment2;
  treble: Segment2;
}

/** One string over the length of the board. */
export interface StringLine {
  /** 1 = the highest string (treble side), as on string packs. */
  number: number;
  /** Diameter in mm. */
  gauge: number;
  line: Segment2;
}

/**
 * The outermost strings over the length of the board. The edge distances are constant, so the strings
 * run parallel to the board edges.
 */
export function outerStrings(p: FretboardParams): OuterStrings {
  const y0 = boardStart(p);
  const yEnd = boardEnd(p);
  const hw0 = halfWidthAt(p, y0);
  const hwEnd = halfWidthAt(p, yEnd);
  return {
    bass: {
      a: { x: -hw0 + p.edgeToBassString, y: y0 },
      b: { x: -hwEnd + p.edgeToBassString, y: yEnd },
    },
    treble: {
      a: { x: hw0 - p.edgeToTrebleString, y: y0 },
      b: { x: hwEnd - p.edgeToTrebleString, y: yEnd },
    },
  };
}

/**
 * Centre X of each string, from the bass string (−X) to the treble string (+X), between the outer
 * string centres `xBass` and `xTreble` (§6.3):
 * - `equal`: equal centre-to-centre distances;
 * - `compensated`: equal gaps between the string surfaces, so thicker strings get more room.
 * `gaugesBassFirst` are the diameters from the bass string to the treble string.
 */
export function stringCentres(
  xBass: number,
  xTreble: number,
  gaugesBassFirst: readonly number[],
  spacing: FretboardParams['stringSpacing'],
): number[] {
  const n = gaugesBassFirst.length;
  if (n < 2) return [xBass];
  if (spacing === 'equal') {
    return gaugesBassFirst.map((_, i) => xBass + ((xTreble - xBass) * i) / (n - 1));
  }
  const d = gaugesBassFirst;
  const inner = d.slice(1, -1).reduce((sum, v) => sum + v, 0);
  const gap = (xTreble - xBass - d[0]! / 2 - d[n - 1]! / 2 - inner) / (n - 1);
  const xs = [xBass];
  for (let i = 1; i < n; i++) xs.push(xs[i - 1]! + d[i - 1]! / 2 + gap + d[i]! / 2);
  xs[n - 1] = xTreble; // exact, without rounding drift
  return xs;
}

/**
 * The smallest gap between the surfaces of neighbouring strings at the nut and at the board end
 * (negative if they overlap).
 */
export function minStringGap(p: FretboardParams): number {
  const outer = outerStrings(p);
  const bassFirst = [...p.stringGauges].reverse();
  let min = Infinity;
  for (const end of ['a', 'b'] as const) {
    const xs = stringCentres(outer.bass[end].x, outer.treble[end].x, bassFirst, p.stringSpacing);
    for (let i = 1; i < xs.length; i++) {
      min = Math.min(min, xs[i]! - xs[i - 1]! - bassFirst[i]! / 2 - bassFirst[i - 1]! / 2);
    }
  }
  return min;
}

/** All strings, from string 1 (treble) to the lowest string (bass). */
export function strings(p: FretboardParams): StringLine[] {
  const outer = outerStrings(p);
  const bassFirst = [...p.stringGauges].reverse();
  const at = (end: 'a' | 'b') =>
    stringCentres(outer.bass[end].x, outer.treble[end].x, bassFirst, p.stringSpacing);
  const xa = at('a');
  const xb = at('b');
  const n = bassFirst.length;
  return bassFirst
    .map((gauge, i) => ({
      number: n - i,
      gauge,
      line: { a: { x: xa[i]!, y: outer.bass.a.y }, b: { x: xb[i]!, y: outer.bass.b.y } },
    }))
    .reverse();
}
