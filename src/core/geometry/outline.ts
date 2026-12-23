import type { FretboardParams } from '../params';
import { edgePoint, fretLine, scaleLayout, shiftLine, type CrossLine } from './fan';
import type { Point2 } from './types';

/**
 * Y position of the 12th fret, the second reference point of the width taper: L/2, or on a fanned
 * board where the 12th fret crosses the centreline (iteration 22).
 */
export function twelfthFretY(p: FretboardParams): number {
  return scaleLayout(p).twelfthY;
}

/** True if the board has a zero fret (iteration 16); fretless boards have none. */
export function hasZeroFret(p: FretboardParams): boolean {
  return p.zeroFret && !p.fretless;
}

/**
 * Y of the head end of the board (iteration 16), ≤ 0. y = 0 is the scale origin: the zero fret, or
 * else the nut's front face. The board extends before it by the distance from the zero fret to the
 * nut, and by the nut slot plus the extension before it. Without a nut slot the nut stands against
 * the head end. These distances are measured across the (slanted, iteration 22) nut, so along the
 * centreline they grow by `headStretch`.
 */
export function boardStart(p: FretboardParams): number {
  const nutSlot = p.nutSlot ? p.nutSlotWidth + p.nutSlotExtension : 0;
  const before = (hasZeroFret(p) ? p.zeroFretNutDistance : 0) + nutSlot;
  return before === 0 ? 0 : -before * headStretch(p);
}

/**
 * Length along the centreline per unit of distance across the nut: 1 on a single-scale board, 1/cos
 * of the nut's fan angle on a fanned one (iteration 22).
 */
export function headStretch(p: FretboardParams): number {
  return Math.hypot(1, nutLine(p).slope);
}

/** Y of the body end of the board on the centreline: last fret plus the extra length. */
export function boardEnd(p: FretboardParams): number {
  return fretLine(p, p.fretCount).y + p.extraLength;
}

/** The nut line (fret 0): the scale origin, crossing the centreline at y = 0. */
export function nutLine(p: FretboardParams): CrossLine {
  return { y: 0, slope: fretLine(p, 0).slope };
}

/** The head end of the board: parallel to the nut (iteration 22), at `boardStart` on the centreline. */
export function startLine(p: FretboardParams): CrossLine {
  return shiftLine(nutLine(p), boardStart(p));
}

/** The body end of the board: parallel to the last fret (iteration 22), `extraLength` after it. */
export function endLine(p: FretboardParams): CrossLine {
  return shiftLine(fretLine(p, p.fretCount), p.extraLength);
}

/** The smallest and largest Y of the board (its corners; the centreline ends on a single-scale board). */
export function boardSpan(p: FretboardParams): { min: number; max: number } {
  const c = outline(p);
  return {
    min: Math.min(c[0]!.y, c[1]!.y),
    max: Math.max(c[2]!.y, c[3]!.y),
  };
}

/** Total board length on the centreline, from the head end to the body end. */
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
 * bass-head end, treble-head end, treble-body end, bass-body end. On a fanned board the ends are
 * slanted (iteration 22).
 */
export function outline(p: FretboardParams): Point2[] {
  const start = startLine(p);
  const end = endLine(p);
  return [
    edgePoint(p, start, -1),
    edgePoint(p, start, 1),
    edgePoint(p, end, 1),
    edgePoint(p, end, -1),
  ];
}
