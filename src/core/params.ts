import { z } from 'zod';

/**
 * All parameters that define a fretboard. Lengths are in millimetres.
 * Coordinate system: X = width (0 at centerline, + towards treble), Y = scale length (0 at nut,
 * + towards body), Z = thickness (0 at glue face). See docs/design.md §4.2.
 */
export interface FretboardParams {
  /** Id of the preset (instrument type) this parameter set was derived from. */
  instrumentType: string;
  scaleLength: number;
  fretCount: number;
  widthAtNut: number;
  widthAt12: number;
  /** Distance from the bass edge (−X) to the bass string. */
  edgeToBassString: number;
  /** Distance from the treble edge (+X) to the treble string. */
  edgeToTrebleString: number;
  /** Radius at the nut; `null` = flat. */
  radiusAtNut: number | null;
  /** Radius at the 12th fret; `null` = flat. */
  radiusAt12: number | null;
  /** Thickness at the board edges (constant along the length). The crown is thicker on radiused boards. */
  thickness: number;
  fretSlotWidth: number;
  /** Slot depth measured from the local top surface. */
  fretSlotDepth: number;
  /** Blind binding: slots stop short of the edges by `bindingWidth`. */
  blindBinding: boolean;
  bindingWidth: number;
  /** Extra board length after the last fret, towards the soundhole/body. */
  extraLength: number;
  /** Fretless board: no fret slots. */
  fretless: boolean;
  /** Fretless only: cut (shallow) lines at fret positions, e.g. for veneer inlays or engraving. */
  fretLines: boolean;
  fretLineWidth: number;
  fretLineDepth: number;
}

const finite = z.number().finite();

/** Structural schema: used to parse untrusted data (localStorage, URL). Semantic rules live in validateParams. */
export const fretboardParamsSchema = z.object({
  instrumentType: z.string(),
  scaleLength: finite,
  fretCount: z.number().int(),
  widthAtNut: finite,
  widthAt12: finite,
  edgeToBassString: finite,
  edgeToTrebleString: finite,
  radiusAtNut: finite.nullable(),
  radiusAt12: finite.nullable(),
  thickness: finite,
  fretSlotWidth: finite,
  fretSlotDepth: finite,
  blindBinding: z.boolean(),
  bindingWidth: finite,
  extraLength: finite,
  fretless: z.boolean(),
  fretLines: z.boolean(),
  fretLineWidth: finite,
  fretLineDepth: finite,
}) satisfies z.ZodType<FretboardParams>;

export type ParamKey = keyof FretboardParams;

export const PARAM_KEYS = Object.keys(fretboardParamsSchema.shape) as ParamKey[];

export const MAX_FRETS = 36;

/**
 * A validation problem. `code` maps to the i18n key `validation.<code>`; `values` are interpolation
 * values in mm (the UI converts them to the display unit).
 */
export interface ValidationIssue {
  field: ParamKey;
  code: ValidationCode;
  values?: Record<string, number>;
}

export const VALIDATION_CODES = [
  'mustBePositive',
  'mustNotBeNegative',
  'fretCountRange',
  'stringsDoNotFit',
  'radiusMixedFlat',
  'radiusTooSmall',
  'slotDepthTooDeep',
  'bindingTooWide',
  'boardTooNarrow',
  'extraLengthTooShort',
  'slotsOverlap',
] as const;

export type ValidationCode = (typeof VALIDATION_CODES)[number];
