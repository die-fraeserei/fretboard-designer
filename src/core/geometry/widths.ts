import type { FretboardParams } from '../params';

/** Rounds away floating-point noise, so converting back and forth gives the same values. */
const clean = (v: number) => Math.round(v * 1e6) / 1e6;

type WidthInputs = Pick<
  FretboardParams,
  'widthAtNut' | 'widthAt12' | 'edgeToBassString' | 'edgeToTrebleString'
>;
type SpreadInputs = Pick<
  FretboardParams,
  'stringSpreadAtNut' | 'stringSpreadAtSaddle' | 'edgeToBassString' | 'edgeToTrebleString'
>;

/**
 * The outer-string spreads at the nut and the saddle (y = scale length) of a board defined by its
 * widths (§6.2/§6.3): the width is linear in y, the edge distances are constant.
 */
export function spreadsFromWidths(p: WidthInputs) {
  const edges = p.edgeToBassString + p.edgeToTrebleString;
  return {
    stringSpreadAtNut: clean(p.widthAtNut - edges),
    stringSpreadAtSaddle: clean(2 * p.widthAt12 - p.widthAtNut - edges),
  };
}

/** The widths at the nut and the 12th fret (y = L/2) of a board defined by its string spreads. */
export function widthsFromSpreads(p: SpreadInputs) {
  const edges = p.edgeToBassString + p.edgeToTrebleString;
  return {
    widthAtNut: clean(p.stringSpreadAtNut + edges),
    widthAt12: clean((p.stringSpreadAtNut + p.stringSpreadAtSaddle) / 2 + edges),
  };
}

/**
 * The params with the widths that the geometry uses: unchanged in `width` mode, derived from the
 * string spreads and edge distances in `strings` mode.
 */
export function resolveWidths(p: FretboardParams): FretboardParams {
  return p.widthMode === 'strings' ? { ...p, ...widthsFromSpreads(p) } : p;
}
