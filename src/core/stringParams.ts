import { gaugesFor } from '../config/stringSets';
import type { FretboardParams, StoredParams } from './params';
import { spreadsFromWidths } from './geometry/widths';

/** The string parameters that come from the preset (the width mode and spreads come from the widths). */
export type StringParams = Pick<FretboardParams, 'stringCount' | 'stringSpacing' | 'stringGauges'>;

/** String parameters for data that has none: six strings, equal spacing, the first 6-string set. */
export function defaultStringParams(): StringParams {
  return { stringCount: 6, stringSpacing: 'equal', stringGauges: gaugesFor(6) };
}

/**
 * Fills missing parameters of iteration 15 (older data): the width mode is `width`, the spreads
 * follow from the widths, and the strings come from `defaults`. Gauges that are missing for a given
 * string count come from the first set with that many strings.
 */
export function completeStrings(
  p: StoredParams,
  defaults: StringParams = defaultStringParams(),
): FretboardParams {
  const stringCount = p.stringCount ?? defaults.stringCount;
  const stringGauges =
    p.stringGauges ??
    (stringCount === defaults.stringCount ? defaults.stringGauges : gaugesFor(stringCount));
  const spreads = spreadsFromWidths(p);
  return {
    ...p,
    widthMode: p.widthMode ?? 'width',
    stringSpreadAtNut: p.stringSpreadAtNut ?? spreads.stringSpreadAtNut,
    stringSpreadAtSaddle: p.stringSpreadAtSaddle ?? spreads.stringSpreadAtSaddle,
    stringCount,
    stringSpacing: p.stringSpacing ?? defaults.stringSpacing,
    stringGauges: [...stringGauges],
  };
}
