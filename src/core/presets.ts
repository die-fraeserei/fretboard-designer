import type { FretboardParams } from './params';

/**
 * An instrument type: a named set of default parameters. To add a type (e.g. a bass), add an entry to
 * PRESETS and a label under `presets.<id>` in the locale files.
 */
export interface InstrumentPreset {
  id: string;
  params: FretboardParams;
}

/** Defaults shared by all types unless overridden. */
const common = {
  edgeToBassString: 4.5,
  edgeToTrebleString: 4.5,
  thickness: 5,
  fretSlotWidth: 0.6,
  fretSlotDepth: 2.5,
  blindBinding: false,
  bindingWidth: 2,
  extraLength: 15,
  fretless: false,
  fretLines: false,
  fretLineWidth: 0.6,
  fretLineDepth: 1,
} satisfies Partial<FretboardParams>;

export const PRESETS = {
  nylon: {
    id: 'nylon',
    params: {
      ...common,
      instrumentType: 'nylon',
      scaleLength: 650,
      fretCount: 19,
      widthAtNut: 52,
      widthAt12: 62,
      radiusAtNut: null,
      radiusAt12: null,
    },
  },
  steel: {
    id: 'steel',
    params: {
      ...common,
      instrumentType: 'steel',
      scaleLength: 645,
      fretCount: 20,
      widthAtNut: 44,
      widthAt12: 54,
      radiusAtNut: 406.5,
      radiusAt12: 406.5,
    },
  },
  /** 34" electric bass, Precision style (decided 2026-12-10). */
  bass: {
    id: 'bass',
    params: {
      ...common,
      instrumentType: 'bass',
      scaleLength: 864,
      fretCount: 20,
      widthAtNut: 41.3,
      widthAt12: 55,
      radiusAtNut: 241.3,
      radiusAt12: 241.3,
    },
  },
} as const satisfies Record<string, InstrumentPreset>;

export type PresetId = keyof typeof PRESETS;

export const presetIds = Object.keys(PRESETS) as PresetId[];

export const DEFAULT_PRESET: PresetId = 'nylon';

export function isPresetId(id: string): id is PresetId {
  return Object.hasOwn(PRESETS, id);
}

/** A fresh, mutable copy of a preset's parameters, optionally with overrides. */
export function paramsFromPreset(
  id: PresetId,
  overrides: Partial<FretboardParams> = {},
): FretboardParams {
  return { ...PRESETS[id].params, ...overrides };
}
