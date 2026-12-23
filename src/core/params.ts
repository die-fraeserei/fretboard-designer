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
  /**
   * How the board width is defined (iteration 15): `width` = the widths at the nut and the 12th
   * fret; `strings` = the spread of the outer strings at the nut and the saddle plus the edge
   * distances. In `strings` mode, `widthAtNut` and `widthAt12` are derived (`resolveWidths`).
   */
  widthMode: WidthMode;
  /** Distance between the centres of the outer strings at the nut (`strings` mode). */
  stringSpreadAtNut: number;
  /** Distance between the centres of the outer strings at the saddle, i.e. at the scale length (`strings` mode). */
  stringSpreadAtSaddle: number;
  /** Number of strings (iteration 15). */
  stringCount: number;
  /**
   * How the inner strings are spread between the outer strings: `equal` centre-to-centre, or
   * `compensated` for the gauges (equal gaps between the string surfaces).
   */
  stringSpacing: StringSpacing;
  /** String diameters in mm, from string 1 (the highest, treble side) to the lowest (bass side). */
  stringGauges: number[];
  /**
   * Zero fret (iteration 16): a fret slot at y = 0, the scale origin. The nut is
   * `zeroFretNutDistance` before it, towards the headstock. Ignored on fretless boards.
   */
  zeroFret: boolean;
  /**
   * Distance from the zero-fret centre to the nut's front face; at least
   * `limits.json` → `minZeroFretNutDistance`. Without a nut slot the nut stands against the head end.
   */
  zeroFretNutDistance: number;
  /** Depth of the zero-fret slot; `null` = the fret slot depth (the default, shown in the field until edited). */
  zeroFretSlotDepth: number | null;
  /**
   * Nut slot (iteration 16): a rebate across the full width at the head end of the board, with a
   * flat bottom. Without a zero fret, its wall (the nut's front face) is at y = 0.
   */
  nutSlot: boolean;
  /** Width of the nut slot along the neck (the nut thickness). */
  nutSlotWidth: number;
  /** Depth of the nut slot, below the crown at the nut's front face. */
  nutSlotDepth: number;
  /** Board length before the nut slot, towards the head; 0 = the slot is open at the head end. */
  nutSlotExtension: number;
  /**
   * Fanned frets (iteration 22): the bass and treble strings have their own scale lengths
   * (`scaleBass`, `scaleTreble`); `scaleLength` is then unused. The fret `perpendicularFret` is
   * perpendicular to the centreline (0 = the nut). See docs/design.md §6.10.
   */
  multiscale: boolean;
  /** Scale length of the bass (lowest) string, multiscale only. */
  scaleBass: number;
  /** Scale length of the treble (highest) string, multiscale only. */
  scaleTreble: number;
  /** The fret perpendicular to the centreline, 0…fretCount; multiscale only. */
  perpendicularFret: number;
  /** Side dots in the bass edge (iteration 24, docs/design.md §6.13). */
  sideDots: boolean;
  /** The frets with side dots, each with 1–4 dots; kept while `sideDots` is off. */
  sideDotFrets: SideDotFret[];
}

export const SIDE_DOT_ALIGNS = ['center', 'left', 'right'] as const;
export type SideDotAlign = (typeof SIDE_DOT_ALIGNS)[number];
export const SIDE_DOT_POSITIONS = ['center', 'bottom', 'front'] as const;
export type SideDotPosition = (typeof SIDE_DOT_POSITIONS)[number];
export const MAX_SIDE_DOTS_PER_FRET = 4;

/**
 * The side dots of one fret (iteration 24): between fret `fret − 1` and `fret`, along the bass
 * edge. `center` puts the group midway; `left` puts the first dot `offset` after fret `fret − 1`
 * (towards the body), `right` the last dot `offset` before fret `fret`. Distances are measured along
 * the edge, between dot centres.
 */
export interface SideDotFret {
  fret: number;
  align: SideDotAlign;
  offset: number;
  /** Centre to centre of neighbouring dots. */
  spacing: number;
  dots: SideDot[];
}

/**
 * One side dot: its diameter, where it sits across the edge (`center` of the edge thickness, or
 * `distance` from the glue face (`bottom`) or the top face (`front`) to its centre) and its depth
 * (`null`: the default depth of side-dots.json).
 */
export interface SideDot {
  diameter: number;
  position: SideDotPosition;
  distance: number;
  depth: number | null;
}

export const WIDTH_MODES = ['width', 'strings'] as const;
export type WidthMode = (typeof WIDTH_MODES)[number];

export const STRING_SPACINGS = ['equal', 'compensated'] as const;
export type StringSpacing = (typeof STRING_SPACINGS)[number];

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
  widthMode: z.enum(WIDTH_MODES),
  stringSpreadAtNut: finite,
  stringSpreadAtSaddle: finite,
  stringCount: z.number().int(),
  stringSpacing: z.enum(STRING_SPACINGS),
  stringGauges: z.array(finite),
  zeroFret: z.boolean(),
  zeroFretNutDistance: finite,
  zeroFretSlotDepth: finite.nullable(),
  nutSlot: z.boolean(),
  nutSlotWidth: finite,
  nutSlotDepth: finite,
  nutSlotExtension: finite,
  multiscale: z.boolean(),
  scaleBass: finite,
  scaleTreble: finite,
  perpendicularFret: z.number().int(),
  sideDots: z.boolean(),
  sideDotFrets: z.array(
    z.object({
      fret: z.number().int(),
      align: z.enum(SIDE_DOT_ALIGNS),
      offset: finite,
      spacing: finite,
      dots: z
        .array(
          z.object({
            diameter: finite,
            position: z.enum(SIDE_DOT_POSITIONS),
            distance: finite,
            depth: finite.nullable(),
          }),
        )
        .min(1)
        .max(MAX_SIDE_DOTS_PER_FRET),
    }),
  ),
}) satisfies z.ZodType<FretboardParams>;

/** The width mode and string parameters (iteration 15): data from before has none of them. */
export const STRING_KEYS = [
  'widthMode',
  'stringSpreadAtNut',
  'stringSpreadAtSaddle',
  'stringCount',
  'stringSpacing',
  'stringGauges',
] as const;
export type StringKey = (typeof STRING_KEYS)[number];

/** The zero fret and nut slot parameters (iteration 16): data from before has none of them. */
export const NUT_KEYS = [
  'zeroFret',
  'zeroFretNutDistance',
  'zeroFretSlotDepth',
  'nutSlot',
  'nutSlotWidth',
  'nutSlotDepth',
  'nutSlotExtension',
] as const;
export type NutKey = (typeof NUT_KEYS)[number];

/** The multiscale parameters (iteration 22): data from before has none of them. */
export const MULTISCALE_KEYS = [
  'multiscale',
  'scaleBass',
  'scaleTreble',
  'perpendicularFret',
] as const;
export type MultiscaleKey = (typeof MULTISCALE_KEYS)[number];

/** The side dot parameters (iteration 24): data from before has none of them. */
export const SIDE_DOT_KEYS = ['sideDots', 'sideDotFrets'] as const;
export type SideDotKey = (typeof SIDE_DOT_KEYS)[number];

/**
 * Schema for stored or shared params: like `fretboardParamsSchema`, but the parameters added later
 * may be missing (designs, links and preset files from before iterations 15, 16, 22 and 24).
 * `completeParams` fills them.
 */
export const storedParamsSchema = fretboardParamsSchema.partial({
  widthMode: true,
  stringSpreadAtNut: true,
  stringSpreadAtSaddle: true,
  stringCount: true,
  stringSpacing: true,
  stringGauges: true,
  zeroFret: true,
  zeroFretNutDistance: true,
  zeroFretSlotDepth: true,
  nutSlot: true,
  nutSlotWidth: true,
  nutSlotDepth: true,
  nutSlotExtension: true,
  multiscale: true,
  scaleBass: true,
  scaleTreble: true,
  perpendicularFret: true,
  sideDots: true,
  sideDotFrets: true,
});
export type StoredParams = z.infer<typeof storedParamsSchema>;

export type ParamKey = keyof FretboardParams;

export const PARAM_KEYS = Object.keys(fretboardParamsSchema.shape) as ParamKey[];

export const MAX_FRETS = 36;

/** String count range (iteration 15). */
export const MIN_STRINGS = 4;
export const MAX_STRINGS = 8;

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
  'thicknessRange',
  'stringsDoNotFit',
  'radiusMixedFlat',
  'radiusTooSmall',
  'radiusTooSmallAtEnd',
  'radiusZeroAtEnd',
  'slotDepthTooDeep',
  'bindingTooWide',
  'boardTooNarrow',
  'extraLengthTooShort',
  'slotsOverlap',
  'stringCountRange',
  'gaugeCountMismatch',
  'stringsTooTight',
  'zeroFretTooClose',
  'nutSlotTooNarrow',
  'nutSlotTooShallow',
  'bassScaleShorter',
  'perpendicularFretRange',
  'fanTooSteep',
] as const;

export type ValidationCode = (typeof VALIDATION_CODES)[number];
