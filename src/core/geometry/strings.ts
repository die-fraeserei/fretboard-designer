import type { FretboardParams } from '../params';
import { boardLength, halfWidthAt } from './outline';
import type { Segment2 } from './types';

export interface OuterStrings {
  bass: Segment2;
  treble: Segment2;
}

/**
 * The outermost strings over the length of the board. The edge distances are constant, so the strings
 * run parallel to the board edges.
 */
export function outerStrings(p: FretboardParams): OuterStrings {
  const yEnd = boardLength(p);
  const hw0 = halfWidthAt(p, 0);
  const hwEnd = halfWidthAt(p, yEnd);
  return {
    bass: {
      a: { x: -hw0 + p.edgeToBassString, y: 0 },
      b: { x: -hwEnd + p.edgeToBassString, y: yEnd },
    },
    treble: {
      a: { x: hw0 - p.edgeToTrebleString, y: 0 },
      b: { x: hwEnd - p.edgeToTrebleString, y: yEnd },
    },
  };
}
