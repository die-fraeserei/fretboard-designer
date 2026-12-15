import type { FretboardParams } from '../params';
import { frets } from './frets';
import { halfWidthAt, hasZeroFret } from './outline';
import { surfaceZ } from './surface';

export type SlotKind = 'fret' | 'fretLine';

/** A slot perpendicular to the centerline, centered on a fret line. */
export interface Slot {
  /** Fret number; 0 is the zero fret (iteration 16). */
  fret: number;
  kind: SlotKind;
  /** Centerline position along the length. */
  y: number;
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

  const positions = frets(p).map((f) => ({ fret: f.number, y: f.y, depth }));
  if (hasZeroFret(p)) positions.unshift({ fret: 0, y: 0, depth: p.zeroFretSlotDepth ?? depth });

  return positions.map(({ fret, y, depth }) => {
    const hwNarrow = Math.min(halfWidthAt(p, y - width / 2), halfWidthAt(p, y + width / 2));
    const hw = p.blindBinding ? hwNarrow - p.bindingWidth : halfWidthAt(p, y);
    return { fret, kind, y, width, depth, xMin: -hw, xMax: hw, blind: p.blindBinding };
  });
}

/** Z of the slot bottom at x: follows the top surface (depth is measured from the local surface). */
export function slotBottomZ(p: FretboardParams, slot: Slot, x: number): number {
  return surfaceZ(p, x, slot.y) - slot.depth;
}
