import { gaugesFor } from '../config/stringSets';
import type { FretboardParams, MultiscaleKey, NutKey, StoredParams } from './params';
import { spreadsFromWidths } from './geometry/widths';

/** The string parameters that come from the preset (the width mode and spreads come from the widths). */
export type StringParams = Pick<FretboardParams, 'stringCount' | 'stringSpacing' | 'stringGauges'>;

/** String parameters for data that has none: six strings, equal spacing, the first 6-string set. */
export function defaultStringParams(): StringParams {
  return { stringCount: 6, stringSpacing: 'equal', stringGauges: gaugesFor(6) };
}

/** Zero fret and nut slot for data that has none (iteration 16): both off, with usable sizes. */
export const DEFAULT_NUT_PARAMS = {
  zeroFret: false,
  zeroFretNutDistance: 3,
  zeroFretSlotDepth: null,
  nutSlot: false,
  nutSlotWidth: 4.8,
  nutSlotDepth: 3,
  nutSlotExtension: 0,
} as const satisfies Pick<FretboardParams, NutKey>;

/**
 * Multiscale parameters for data that has none (iteration 22): off; switched on, the treble string
 * keeps the scale length and the bass string is one inch longer, with fret 7 perpendicular.
 */
export function defaultMultiscaleParams(scaleLength: number): Pick<FretboardParams, MultiscaleKey> {
  return {
    multiscale: false,
    scaleBass: scaleLength + 25.4,
    scaleTreble: scaleLength,
    perpendicularFret: 7,
  };
}

/**
 * Fills the parameters that older data lacks.
 * - Iteration 15: the width mode is `width`, the spreads follow from the widths, and the strings
 *   come from `defaults`. Gauges that are missing for a given string count come from the first set
 *   with that many strings.
 * - Iteration 16: no zero fret and no nut slot (`DEFAULT_NUT_PARAMS`).
 * - Iteration 22: single scale (`defaultMultiscaleParams`).
 * - Iteration 24: no side dots (the dots are filled in when they are switched on).
 */
export function completeParams(
  p: StoredParams,
  defaults: StringParams = defaultStringParams(),
): FretboardParams {
  const stringCount = p.stringCount ?? defaults.stringCount;
  const stringGauges =
    p.stringGauges ??
    (stringCount === defaults.stringCount ? defaults.stringGauges : gaugesFor(stringCount));
  const spreads = spreadsFromWidths(p);
  const nut = DEFAULT_NUT_PARAMS;
  const ms = defaultMultiscaleParams(p.scaleLength);
  return {
    ...p,
    widthMode: p.widthMode ?? 'width',
    stringSpreadAtNut: p.stringSpreadAtNut ?? spreads.stringSpreadAtNut,
    stringSpreadAtSaddle: p.stringSpreadAtSaddle ?? spreads.stringSpreadAtSaddle,
    stringCount,
    stringSpacing: p.stringSpacing ?? defaults.stringSpacing,
    stringGauges: [...stringGauges],
    zeroFret: p.zeroFret ?? nut.zeroFret,
    zeroFretNutDistance: p.zeroFretNutDistance ?? nut.zeroFretNutDistance,
    zeroFretSlotDepth:
      p.zeroFretSlotDepth === undefined ? nut.zeroFretSlotDepth : p.zeroFretSlotDepth,
    nutSlot: p.nutSlot ?? nut.nutSlot,
    nutSlotWidth: p.nutSlotWidth ?? nut.nutSlotWidth,
    nutSlotDepth: p.nutSlotDepth ?? nut.nutSlotDepth,
    nutSlotExtension: p.nutSlotExtension ?? nut.nutSlotExtension,
    multiscale: p.multiscale ?? ms.multiscale,
    scaleBass: p.scaleBass ?? ms.scaleBass,
    scaleTreble: p.scaleTreble ?? ms.scaleTreble,
    perpendicularFret: p.perpendicularFret ?? ms.perpendicularFret,
    sideDots: p.sideDots ?? false,
    sideDotFrets: structuredClone(p.sideDotFrets ?? []),
  };
}
