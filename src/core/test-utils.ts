import fc from 'fast-check';
import { gaugesFor } from '../config/stringSets';
import { LIMITS } from '../config/limits';
import { nutSlotDepthRange } from './geometry/nut';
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
    thickness: fc.double({ min: 3.5, max: 10, noNaN: true }),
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
    zeroFret: fc.boolean(),
    // Distance from the zero fret to the nut, above the minimum.
    zeroFretWood: fc.double({ min: 0, max: 10, noNaN: true }),
    ownZeroFretDepth: fc.boolean(),
    nutSlot: fc.boolean(),
    // At least the 2 mm cutter of the nut slot operation.
    nutSlotWidth: fc.double({ min: 2, max: 8, noNaN: true }),
    nutDepthRatio: fc.double({ min: 0.1, max: 0.9, noNaN: true }),
    nutSlotExtension: fc.oneof(fc.constant(0), fc.double({ min: 0.5, max: 10, noNaN: true })),
    // Fanned frets (iteration 22): the outer strings are ≥ 18 mm apart, so a scale difference of at
    // most 15 mm keeps every fret below 45°.
    multiscale: fc.boolean(),
    fanDelta: fc.double({ min: 0, max: 15, noNaN: true }),
    perpendicularFret: fc.integer({ min: 0, max: 30 }),
  })
  .map((r): FretboardParams => {
    const widths = { widthAtNut: r.widthAtNut, widthAt12: r.widthAtNut + r.taper };
    // Both width modes describe the same board.
    const spreads = spreadsFromWidths({
      ...widths,
      edgeToBassString: r.edge,
      edgeToTrebleString: r.edge,
    });
    const p: FretboardParams = {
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
      zeroFret: r.zeroFret,
      // At least the minimum of limits.json (2.5), which is more than half the widest slot.
      zeroFretNutDistance: LIMITS.minZeroFretNutDistance + r.zeroFretWood,
      zeroFretSlotDepth: r.ownZeroFretDepth ? r.thickness * r.depthRatio * 0.8 : null,
      nutSlot: r.nutSlot,
      nutSlotWidth: r.nutSlotWidth,
      nutSlotDepth: 0,
      nutSlotExtension: r.nutSlotExtension,
      multiscale: r.multiscale,
      scaleBass: r.scaleLength + r.fanDelta,
      scaleTreble: r.scaleLength,
      perpendicularFret: Math.min(r.perpendicularFret, r.fretCount),
      sideDots: false,
      sideDotFrets: [],
    };
    // Between the crown rise (the bottom reaches both edges) and the crown thickness.
    const { min, max } = nutSlotDepthRange(p);
    return { ...p, nutSlotDepth: min + (max - min) * r.nutDepthRatio };
  });

/** Params as stored before iteration 15: without the string parameters. */
export function withoutStrings<T extends object>(p: T): Omit<T, StringKey> {
  return Object.fromEntries(
    Object.entries(p).filter(([k]) => !(STRING_KEYS as readonly string[]).includes(k)),
  ) as Omit<T, StringKey>;
}
