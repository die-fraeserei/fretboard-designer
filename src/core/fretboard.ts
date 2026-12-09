import type { FretboardParams, ValidationIssue } from './params';
import { validateParams } from './validation';
import { frets, type Fret } from './geometry/frets';
import { boardLength, outline, widthAt, twelfthFretY } from './geometry/outline';
import { outerStrings, type OuterStrings } from './geometry/strings';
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
  length: number;
  outline: Point2[];
  frets: Fret[];
  slots: Slot[];
  strings: OuterStrings;
  stations: { nut: Station; twelfth: Station; end: Station };
  maxCrownThickness: number;
}

export type FretboardResult =
  | { ok: true; params: FretboardParams; geometry: FretboardGeometry }
  | { ok: false; params: FretboardParams; issues: ValidationIssue[] };

function station(p: FretboardParams, y: number): Station {
  return { y, width: widthAt(p, y), crownThickness: crownThicknessAt(p, y) };
}

/** Single entry point for the UI and exporters: validate, then derive all geometry. */
export function computeFretboard(p: FretboardParams): FretboardResult {
  const issues = validateParams(p);
  if (issues.length > 0) return { ok: false, params: p, issues };
  const length = boardLength(p);
  return {
    ok: true,
    params: p,
    geometry: {
      length,
      outline: outline(p),
      frets: frets(p),
      slots: slots(p),
      strings: outerStrings(p),
      stations: {
        nut: station(p, 0),
        twelfth: station(p, twelfthFretY(p)),
        end: station(p, length),
      },
      maxCrownThickness: maxCrownThickness(p),
    },
  };
}
