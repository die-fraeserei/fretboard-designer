import type { FretboardParams, ValidationIssue } from './params';
import { validateParams } from './validation';
import { resolveWidths } from './geometry/widths';
import { frets, type Fret } from './geometry/frets';
import { boardEnd, boardStart, outline, widthAt, twelfthFretY } from './geometry/outline';
import { nutSlot, type NutSlot } from './geometry/nut';
import { strings, type StringLine } from './geometry/strings';
import { slots, type Slot } from './geometry/slots';
import { crownThicknessAt, maxCrownThickness } from './geometry/surface';
import type { Point2 } from './geometry/types';

/** Derived values at a few reference stations, for display. */
export interface Station {
  y: number;
  width: number;
  crownThickness: number;
}

export interface FretboardGeometry {
  /** Y of the head end (≤ 0; below 0 with a zero fret or a nut slot, iteration 16). */
  start: number;
  /** Y of the body end. */
  end: number;
  /** Total length, `end − start`. */
  length: number;
  outline: Point2[];
  frets: Fret[];
  /** Fret slots or fret lines, led by the zero-fret slot (fret 0) if there is one. */
  slots: Slot[];
  nutSlot: NutSlot | null;
  /** All strings, from string 1 (treble) to the lowest (bass). */
  strings: StringLine[];
  stations: { nut: Station; twelfth: Station; end: Station };
  maxCrownThickness: number;
}

export type FretboardResult =
  | { ok: true; params: FretboardParams; geometry: FretboardGeometry }
  | { ok: false; params: FretboardParams; issues: ValidationIssue[] };

function station(p: FretboardParams, y: number): Station {
  return { y, width: widthAt(p, y), crownThickness: crownThicknessAt(p, y) };
}

/**
 * Single entry point for the UI and exporters: validate, then derive all geometry. A valid result
 * carries the params with resolved widths (derived from the string spreads in `strings` mode), so
 * every consumer (views, exports, CAM) sees the actual board widths.
 */
export function computeFretboard(input: FretboardParams): FretboardResult {
  const issues = validateParams(input);
  if (issues.length > 0) return { ok: false, params: input, issues };
  const p = resolveWidths(input);
  const start = boardStart(p);
  const end = boardEnd(p);
  return {
    ok: true,
    params: p,
    geometry: {
      start,
      end,
      length: end - start,
      outline: outline(p),
      frets: frets(p),
      slots: slots(p),
      nutSlot: nutSlot(p),
      strings: strings(p),
      stations: {
        nut: station(p, 0),
        twelfth: station(p, twelfthFretY(p)),
        end: station(p, end),
      },
      maxCrownThickness: maxCrownThickness(p),
    },
  };
}
