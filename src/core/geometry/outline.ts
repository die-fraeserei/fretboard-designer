import type { FretboardParams } from '../params';
import { fretDistance } from './scale';
import type { Point2 } from './types';

/** Y position of the 12th fret, the second reference point of the width taper. */
export function twelfthFretY(p: FretboardParams): number {
  return p.scaleLength / 2;
}

/** Total board length (nut edge to end): last fret plus the extra length. */
export function boardLength(p: FretboardParams): number {
  return fretDistance(p.scaleLength, p.fretCount) + p.extraLength;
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
 * bass-nut, treble-nut, treble-end, bass-end.
 */
export function outline(p: FretboardParams): Point2[] {
  const yEnd = boardLength(p);
  const hw0 = halfWidthAt(p, 0);
  const hwEnd = halfWidthAt(p, yEnd);
  return [
    { x: -hw0, y: 0 },
    { x: hw0, y: 0 },
    { x: hwEnd, y: yEnd },
    { x: -hwEnd, y: yEnd },
  ];
}
