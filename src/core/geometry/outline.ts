import type { FretboardParams } from '../params';
import { fretDistance } from './scale';
import type { Point2 } from './types';

/** Y position of the 12th fret, the second reference point of the width taper. */
export function twelfthFretY(p: FretboardParams): number {
  return p.scaleLength / 2;
}

/** True if the board has a zero fret (iteration 16); fretless boards have none. */
export function hasZeroFret(p: FretboardParams): boolean {
  return p.zeroFret && !p.fretless;
}

/**
 * Y of the head end of the board (iteration 16), ≤ 0. y = 0 is the scale origin: the zero fret, or
 * else the nut's front face. The board extends before it by the distance from the zero fret to the
 * nut, and by the nut slot plus the extension before it. Without a nut slot the nut stands against
 * the head end.
 */
export function boardStart(p: FretboardParams): number {
  const nutSlot = p.nutSlot ? p.nutSlotWidth + p.nutSlotExtension : 0;
  const before = (hasZeroFret(p) ? p.zeroFretNutDistance : 0) + nutSlot;
  return before === 0 ? 0 : -before;
}

/** Y of the body end of the board: last fret plus the extra length. */
export function boardEnd(p: FretboardParams): number {
  return fretDistance(p.scaleLength, p.fretCount) + p.extraLength;
}

/** Total board length, from the head end to the body end. */
export function boardLength(p: FretboardParams): number {
  return boardEnd(p) - boardStart(p);
}

/** Board width at position y: linear through (0, widthAtNut) and (L/2, widthAt12), extrapolated. */
export function widthAt(p: FretboardParams, y: number): number {
  return p.widthAtNut + ((p.widthAt12 - p.widthAtNut) * y) / twelfthFretY(p);
}

export function halfWidthAt(p: FretboardParams, y: number): number {
  return widthAt(p, y) / 2;
}

/**
 * Board outline as a closed polygon (counter-clockwise, seen from above / +Z):
 * bass-head end, treble-head end, treble-body end, bass-body end.
 */
export function outline(p: FretboardParams): Point2[] {
  const y0 = boardStart(p);
  const yEnd = boardEnd(p);
  const hw0 = halfWidthAt(p, y0);
  const hwEnd = halfWidthAt(p, yEnd);
  return [
    { x: -hw0, y: y0 },
    { x: hw0, y: y0 },
    { x: hwEnd, y: yEnd },
    { x: -hwEnd, y: yEnd },
  ];
}
