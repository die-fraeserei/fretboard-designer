import type { FretboardParams, ValidationIssue } from './params';
import { validateParams } from './validation';
import { resolveWidths } from './geometry/widths';
import { frets, type Fret } from './geometry/frets';
import {
  boardEnd,
  boardSpan,
  endLine,
  nutLine,
  outline,
  startLine,
  widthAt,
  twelfthFretY,
} from './geometry/outline';
import { isFanned, type CrossLine } from './geometry/fan';
import { edgeFretMarks, type EdgeFretMark } from './geometry/measures';
import { nutSlot, type NutSlot } from './geometry/nut';
import { strings, type StringLine } from './geometry/strings';
import { slots, type Slot } from './geometry/slots';
import { crownThicknessAt, maxCrownThickness } from './geometry/surface';
import type { Point2 } from './geometry/types';
import { placedSideDots, type PlacedSideDot } from './sideDots';

/** Derived values at a few reference stations, for display. */
export interface Station {
  y: number;
  width: number;
  crownThickness: number;
}

export interface FretboardGeometry {
  /**
   * Smallest Y of the board: the head end (≤ 0; below 0 with a zero fret or a nut slot, iteration
   * 16), or its furthest corner on a fanned board (iteration 22).
   */
  start: number;
  /** Largest Y of the board: the body end, or its furthest corner on a fanned board. */
  end: number;
  /** Total length along Y, `end − start`. */
  length: number;
  /** True if the frets are fanned (multiscale with two different scales, iteration 22). */
  fanned: boolean;
  /** The nut line (fret 0, through y = 0), the head end (parallel to it) and the body end (parallel to the last fret). */
  nutLine: CrossLine;
  startLine: CrossLine;
  endLine: CrossLine;
  /** The fret ends on each edge with their distances along it, led by the nut (iteration 22). */
  edgeMarks: { bass: EdgeFretMark[]; treble: EdgeFretMark[] };
  outline: Point2[];
  frets: Fret[];
  /** Fret slots or fret lines, led by the zero-fret slot (fret 0) if there is one. */
  slots: Slot[];
  nutSlot: NutSlot | null;
  /** All strings, from string 1 (treble) to the lowest (bass). */
  strings: StringLine[];
  stations: { nut: Station; twelfth: Station; end: Station };
  maxCrownThickness: number;
  /** The side dots in the bass edge (iteration 24); none while they are switched off. */
  sideDots: PlacedSideDot[];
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
  const { min: start, max: end } = boardSpan(p);
  const fretList = frets(p);
  const nut = nutLine(p);
  return {
    ok: true,
    params: p,
    geometry: {
      start,
      end,
      length: end - start,
      fanned: isFanned(p),
      nutLine: nut,
      startLine: startLine(p),
      endLine: endLine(p),
      edgeMarks: {
        bass: edgeFretMarks(p, { frets: fretList, nutLine: nut }, -1),
        treble: edgeFretMarks(p, { frets: fretList, nutLine: nut }, 1),
      },
      outline: outline(p),
      frets: fretList,
      slots: slots(p),
      nutSlot: nutSlot(p),
      strings: strings(p),
      stations: {
        nut: station(p, 0),
        twelfth: station(p, twelfthFretY(p)),
        end: station(p, boardEnd(p)),
      },
      maxCrownThickness: maxCrownThickness(p),
      sideDots: placedSideDots(p),
    },
  };
}
