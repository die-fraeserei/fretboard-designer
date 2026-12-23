import type { FretboardParams } from '../params';
import { edgeX, lineY, shiftLine, type CrossLine } from './fan';
import { frets } from './frets';
import { hasZeroFret, nutLine } from './outline';
import { surfaceZ } from './surface';
import type { Point2 } from './types';

export type SlotKind = 'fret' | 'fretLine';

/**
 * A slot centred on a fret line: perpendicular to the centerline, or slanted on a fanned board
 * (iteration 22). Its centre line is y(x) = y + slope · x.
 */
export interface Slot {
  /** Fret number; 0 is the zero fret (iteration 16). */
  fret: number;
  kind: SlotKind;
  /** Where the slot's centre line crosses the centerline. */
  y: number;
  /** dy/dx of the centre line; 0 = perpendicular. */
  slope: number;
  /** Width across the slot (perpendicular to its centre line). */
  width: number;
  /** Depth below the local top surface. */
  depth: number;
  /** Slot extent across the board. Through slots end exactly at the board edges. */
  xMin: number;
  xMax: number;
  /** True if the slot stops short of the edges (blind binding). */
  blind: boolean;
}

/**
 * Fret slots (or fret lines on a fretless board with lines enabled), led by the zero-fret slot at
 * y = 0 if the board has one: same width, its own depth if set. With blind binding, the slot ends
 * `bindingWidth` inside the narrowest board edge touched by the slot's width, so the binding is at least
 * `bindingWidth` everywhere.
 */
export function slots(p: FretboardParams): Slot[] {
  if (p.fretless && !p.fretLines) return [];
  const kind: SlotKind = p.fretless ? 'fretLine' : 'fret';
  const width = p.fretless ? p.fretLineWidth : p.fretSlotWidth;
  const depth = p.fretless ? p.fretLineDepth : p.fretSlotDepth;

  const positions = frets(p).map((f) => ({
    fret: f.number,
    line: { y: f.y, slope: f.slope },
    depth,
  }));
  if (hasZeroFret(p)) {
    positions.unshift({ fret: 0, line: nutLine(p), depth: p.zeroFretSlotDepth ?? depth });
  }

  return positions.map(({ fret, line, depth }) => {
    const end = (side: -1 | 1) => {
      if (!p.blindBinding) return edgeX(p, line, side);
      // The narrower of the two slot sides decides, so the binding is at least bindingWidth.
      const half = slotHalfSpanY({ width, slope: line.slope });
      const xs = [-half, half].map((dy) => edgeX(p, shiftLine(line, dy), side, p.bindingWidth));
      return side * Math.min(...xs.map(Math.abs));
    };
    return {
      fret,
      kind,
      y: line.y,
      slope: line.slope,
      width,
      depth,
      xMin: end(-1),
      xMax: end(1),
      blind: p.blindBinding,
    };
  });
}

/** Half the slot's extent along Y at a given x (its sides are parallel to the centre line). */
export function slotHalfSpanY(slot: Pick<Slot, 'width' | 'slope'>): number {
  return (slot.width / 2) * Math.hypot(1, slot.slope);
}

/** The slot's centre line. */
export function slotLine(slot: Pick<Slot, 'y' | 'slope'>): CrossLine {
  return { y: slot.y, slope: slot.slope };
}

/**
 * The slot's outline in the board plane: bass-side and treble-side ends at xMin and xMax, sides
 * parallel to the centre line (a parallelogram on a fanned board): [xMin y0, xMax y0, xMax y1, xMin y1].
 */
export function slotCorners(slot: Pick<Slot, 'y' | 'slope' | 'width' | 'xMin' | 'xMax'>): Point2[] {
  const half = slotHalfSpanY(slot);
  const at = (x: number, dy: number) => ({ x, y: slotY(slot, x) + dy });
  return [at(slot.xMin, -half), at(slot.xMax, -half), at(slot.xMax, half), at(slot.xMin, half)];
}

/** Y of the slot's centre line at x. */
export function slotY(slot: Pick<Slot, 'y' | 'slope'>, x: number): number {
  return lineY(slotLine(slot), x);
}

/** Z of the slot bottom at x: follows the top surface (depth is measured from the local surface). */
export function slotBottomZ(p: FretboardParams, slot: Slot, x: number): number {
  return surfaceZ(p, x, slotY(slot, x)) - slot.depth;
}
