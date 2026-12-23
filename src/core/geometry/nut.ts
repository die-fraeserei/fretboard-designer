import type { FretboardParams } from '../params';
import { edgePoint } from './fan';
import { hasZeroFret, headStretch, nutLine } from './outline';
import type { Point2 } from './types';
import { crownRiseAt, crownThicknessAt } from './surface';

/**
 * The nut slot (iteration 16): a slot across the full board width near the head end, with a flat
 * bottom, open at both edges. Its wall at `yEnd` is the nut's front face. `nutSlotExtension` leaves
 * wood before it, towards the head: then it has a second wall at `yStart`; without, it is open at
 * the head end. Without a zero fret the front face is the scale origin (y = 0); with one, it is
 * `zeroFretNutDistance` before the zero fret.
 */
export interface NutSlot {
  /** Head-side edge of the slot: the head end of the board, or the wall after the extension. */
  yStart: number;
  /** The nut's front face, the slot's wall. */
  yEnd: number;
  /** Depth below the crown at the front face. */
  depth: number;
  /** Z of the flat bottom. */
  bottomZ: number;
  /** True if wood remains before the slot (`nutSlotExtension` > 0): a wall at `yStart`. */
  headWall: boolean;
  /**
   * dy/dx of the walls: parallel to the nut (iteration 22), 0 on a single-scale board. `yStart` and
   * `yEnd` are where the walls cross the centreline.
   */
  slope: number;
  /** The slot across the board: [bass yStart, treble yStart, treble yEnd, bass yEnd], on the edges. */
  corners: Point2[];
}

/** Y of the nut's front face where it crosses the centreline (parallel to the nut line, iteration 22). */
export function nutFaceY(p: FretboardParams): number {
  return hasZeroFret(p) ? -p.zeroFretNutDistance * headStretch(p) : 0;
}

export function nutSlot(p: FretboardParams): NutSlot | null {
  if (!p.nutSlot) return null;
  const yEnd = nutFaceY(p);
  const slope = nutLine(p).slope;
  const wall = (y: number) => ({ y, slope });
  // Like boardStart, so an open slot starts exactly at the head end.
  const yStart = -((hasZeroFret(p) ? p.zeroFretNutDistance : 0) + p.nutSlotWidth) * headStretch(p);
  return {
    yStart,
    yEnd,
    depth: p.nutSlotDepth,
    bottomZ: crownThicknessAt(p, yEnd) - p.nutSlotDepth,
    headWall: p.nutSlotExtension > 0,
    slope,
    corners: [
      edgePoint(p, wall(yStart), -1),
      edgePoint(p, wall(yStart), 1),
      edgePoint(p, wall(yEnd), 1),
      edgePoint(p, wall(yEnd), -1),
    ],
  };
}

/**
 * Range of valid nut slot depths at the front face: deeper than the crown rise, so the flat bottom
 * reaches both edges (they are at the edge thickness), and shallower than the crown thickness.
 */
export function nutSlotDepthRange(p: FretboardParams): { min: number; max: number } {
  const y = nutFaceY(p);
  return { min: crownRiseAt(p, y), max: crownThicknessAt(p, y) };
}
