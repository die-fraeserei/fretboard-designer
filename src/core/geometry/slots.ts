import type { FretboardParams } from '../params';
import { frets } from './frets';
import { halfWidthAt } from './outline';
import { surfaceZ } from './surface';

export type SlotKind = 'fret' | 'fretLine';

/** A slot perpendicular to the centerline, centered on a fret line. */
export interface Slot {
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
 * Fret slots (or fret lines on a fretless board with lines enabled). With blind binding, the slot ends
 * `bindingWidth` inside the narrowest board edge touched by the slot's width, so the binding is at least
 * `bindingWidth` everywhere.
 */
export function slots(p: FretboardParams): Slot[] {
  if (p.fretless && !p.fretLines) return [];
  const kind: SlotKind = p.fretless ? 'fretLine' : 'fret';
  const width = p.fretless ? p.fretLineWidth : p.fretSlotWidth;
  const depth = p.fretless ? p.fretLineDepth : p.fretSlotDepth;

  return frets(p).map((f) => {
    const hwNarrow = Math.min(halfWidthAt(p, f.y - width / 2), halfWidthAt(p, f.y + width / 2));
    const hw = p.blindBinding ? hwNarrow - p.bindingWidth : halfWidthAt(p, f.y);
    return {
      fret: f.number,
      kind,
      y: f.y,
      width,
      depth,
      xMin: -hw,
      xMax: hw,
      blind: p.blindBinding,
    };
  });
}

/** Z of the slot bottom at x: follows the top surface (depth is measured from the local surface). */
export function slotBottomZ(p: FretboardParams, slot: Slot, x: number): number {
  return surfaceZ(p, x, slot.y) - slot.depth;
}
