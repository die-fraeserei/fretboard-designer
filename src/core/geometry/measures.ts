import type { FretboardParams } from '../params';
import type { Fret } from './frets';
import { widthAt } from './outline';
import type { Slot } from './slots';
import { crownThicknessAt, radiusAt } from './surface';

/** Measures of the board at one fret (Dimensions tab, and the fret hover of iteration 13). */
export interface FretMeasures {
  number: number;
  /** Distance from the nut. */
  fromNut: number;
  /** Distance from the previous fret (from the nut for fret 1). */
  fromPrevious: number;
  /** Board width at the fret. */
  width: number;
  /** Length of the slot (or fret line); `null` if the board has none. */
  slotLength: number | null;
  /** Local radius; `null` on a flat board. */
  radius: number | null;
  /** Thickness on the centerline (edge thickness + crown). */
  crownThickness: number;
}

export function fretMeasures(p: FretboardParams, frets: Fret[], slots: Slot[]): FretMeasures[] {
  return frets.map((f, i) => {
    const slot = slots.find((s) => s.fret === f.number);
    return {
      number: f.number,
      fromNut: f.y,
      fromPrevious: f.y - (i === 0 ? 0 : frets[i - 1]!.y),
      width: widthAt(p, f.y),
      slotLength: slot ? slot.xMax - slot.xMin : null,
      radius: radiusAt(p, f.y),
      crownThickness: crownThicknessAt(p, f.y),
    };
  });
}
