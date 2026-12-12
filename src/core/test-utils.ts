import fc from 'fast-check';
import { gaugesFor } from '../config/stringSets';
import { spreadsFromWidths } from './geometry/widths';
import {
  STRING_KEYS,
  WIDTH_MODES,
  STRING_SPACINGS,
  type FretboardParams,
  type StringKey,
} from './params';

/**
 * fast-check arbitrary producing valid parameter sets over realistic ranges (guitars to basses).
 * Constraints are chosen so that validateParams accepts every generated value.
 */
export const validParamsArb: fc.Arbitrary<FretboardParams> = fc
  .record({
    scaleLength: fc.double({ min: 300, max: 900, noNaN: true }),
    fretCount: fc.integer({ min: 1, max: 30 }),
    widthAtNut: fc.double({ min: 30, max: 60, noNaN: true }),
    taper: fc.double({ min: 0, max: 20, noNaN: true }),
    edge: fc.double({ min: 0, max: 6, noNaN: true }),
    radiused: fc.boolean(),
    radiusAtNut: fc.double({ min: 150, max: 1000, noNaN: true }),
    // Compound radius: R12 relative to Rnut. Keeps the extrapolated radius at the board end
    // (≥ 2·R12 − Rnut ≥ 0.5·Rnut ≥ 75 mm) above the largest possible half width (~50 mm).
    radiusFactor: fc.double({ min: 0.75, max: 2, noNaN: true }),
    thickness: fc.double({ min: 3, max: 10, noNaN: true }),
    slotWidth: fc.double({ min: 0.3, max: 1, noNaN: true }),
    depthRatio: fc.double({ min: 0.1, max: 0.9, noNaN: true }),
    blindBinding: fc.boolean(),
    bindingWidth: fc.double({ min: 0.5, max: 5, noNaN: true }),
    // Must exceed half the slot width (max 1 mm), see validation rule extraLengthTooShort.
    extraLength: fc.double({ min: 1, max: 40, noNaN: true }),
    fretless: fc.boolean(),
    fretLines: fc.boolean(),
    // At least 18 mm between the outer strings (width ≥ 30, edges ≤ 6) leaves room for 8 strings.
    stringCount: fc.integer({ min: 4, max: 8 }),
    stringSpacing: fc.constantFrom(...STRING_SPACINGS),
    widthMode: fc.constantFrom(...WIDTH_MODES),
  })
  .map((r): FretboardParams => {
    const widths = { widthAtNut: r.widthAtNut, widthAt12: r.widthAtNut + r.taper };
    // Both width modes describe the same board.
    const spreads = spreadsFromWidths({
      ...widths,
      edgeToBassString: r.edge,
      edgeToTrebleString: r.edge,
    });
    return {
      instrumentType: 'custom',
      scaleLength: r.scaleLength,
      fretCount: r.fretCount,
      widthAtNut: r.widthAtNut,
      widthAt12: r.widthAtNut + r.taper,
      edgeToBassString: r.edge,
      edgeToTrebleString: r.edge,
      radiusAtNut: r.radiused ? r.radiusAtNut : null,
      radiusAt12: r.radiused ? r.radiusAtNut * r.radiusFactor : null,
      thickness: r.thickness,
      fretSlotWidth: r.slotWidth,
      fretSlotDepth: r.thickness * r.depthRatio,
      blindBinding: r.blindBinding,
      bindingWidth: r.bindingWidth,
      extraLength: r.extraLength,
      fretless: r.fretless,
      fretLines: r.fretLines,
      fretLineWidth: r.slotWidth,
      fretLineDepth: r.thickness * r.depthRatio * 0.5,
      stringCount: r.stringCount,
      stringSpacing: r.stringSpacing,
      stringGauges: gaugesFor(r.stringCount),
      widthMode: r.widthMode,
      ...spreads,
    };
  });

/** Params as stored before iteration 15: without the string parameters. */
export function withoutStrings<T extends object>(p: T): Omit<T, StringKey> {
  return Object.fromEntries(
    Object.entries(p).filter(([k]) => !(STRING_KEYS as readonly string[]).includes(k)),
  ) as Omit<T, StringKey>;
}
