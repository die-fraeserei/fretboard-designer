import fc from 'fast-check';
import type { FretboardParams } from './params';
import { paramsFromPreset } from './presets';
import { validParamsArb } from './test-utils';
import { validateParams } from './validation';

const codes = (p: FretboardParams) => validateParams(p).map((i) => `${i.field}:${i.code}`);

describe('validateParams', () => {
  const nylon = paramsFromPreset('nylon');
  const steel = paramsFromPreset('steel');

  it('accepts every generated realistic parameter set', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        expect(validateParams(p)).toEqual([]);
      }),
    );
  });

  it.each([
    ['scaleLength', 0],
    ['widthAtNut', -1],
    ['thickness', 0],
    ['fretSlotWidth', 0],
    ['fretSlotDepth', 0],
    ['scaleLength', NaN],
  ] as const)('rejects non-positive %s = %d', (field, value) => {
    expect(codes({ ...nylon, [field]: value })).toContain(`${field}:mustBePositive`);
  });

  it('rejects negative extra length and edge distances', () => {
    expect(codes({ ...nylon, extraLength: -1 })).toContain('extraLength:mustNotBeNegative');
    expect(codes({ ...nylon, edgeToTrebleString: -0.1 })).toContain(
      'edgeToTrebleString:mustNotBeNegative',
    );
    expect(codes({ ...nylon, extraLength: 0, fretless: true })).toEqual([]);
  });

  it('keeps the edge thickness between 3.5 and 20 mm (limits.json, iteration 20)', () => {
    expect(codes({ ...nylon, thickness: 3.4 })).toEqual(['thickness:thicknessRange']);
    expect(codes({ ...nylon, thickness: 20.1, fretSlotDepth: 2 })).toEqual([
      'thickness:thicknessRange',
    ]);
    expect(codes({ ...nylon, thickness: 3.5, fretSlotDepth: 2 })).toEqual([]);
    expect(codes({ ...nylon, thickness: 20 })).toEqual([]);
    expect(validateParams({ ...nylon, thickness: 2 })[0]!.values).toEqual({ min: 3.5, max: 20 });
  });

  it.each([0, 37, 12.5])('rejects fret count %d', (fretCount) => {
    expect(codes({ ...nylon, fretCount })).toEqual(['fretCount:fretCountRange']);
  });

  it('rejects a board whose taper extrapolates to zero width', () => {
    expect(codes({ ...nylon, widthAtNut: 52, widthAt12: 10, fretCount: 24 })).toEqual([
      'widthAt12:boardTooNarrow',
    ]);
  });

  it('rejects edge distances that leave no room between the outer strings', () => {
    expect(codes({ ...steel, edgeToBassString: 22, edgeToTrebleString: 22 })).toEqual([
      'edgeToBassString:stringsDoNotFit',
    ]);
  });

  it('rejects mixing flat and radiused ends', () => {
    expect(codes({ ...steel, radiusAtNut: null })).toEqual(['radiusAtNut:radiusMixedFlat']);
    // The flat end is reported, since that is the one the user has to change (or the other one cleared).
    expect(codes({ ...nylon, radiusAt12: 300 })).toEqual(['radiusAtNut:radiusMixedFlat']);
  });

  it('rejects a radius smaller than the half width', () => {
    expect(codes({ ...steel, radiusAtNut: 20, radiusAt12: 400 })).toEqual([
      'radiusAtNut:radiusTooSmall',
    ]);
  });

  it('explains a radius that becomes too small beyond the 12th fret (extrapolated)', () => {
    // Shrinking towards the body until it is smaller than the half width at the board end.
    const [issue] = validateParams({ ...steel, radiusAtNut: 300, radiusAt12: 100 });
    expect(issue).toMatchObject({ field: 'radiusAt12', code: 'radiusTooSmallAtEnd' });
    expect(issue!.values!.radius).toBeLessThan(issue!.values!.min!);
    expect(issue!.values!.radius).toBeGreaterThan(0);
    // 400 → 80 mm: the radius would reach zero before the board end.
    expect(codes({ ...steel, radiusAtNut: 400, radiusAt12: 80 })).toEqual([
      'radiusAt12:radiusZeroAtEnd',
    ]);
  });

  it('rejects a slot depth that reaches the edge thickness', () => {
    expect(codes({ ...nylon, fretSlotDepth: 5 })).toEqual(['fretSlotDepth:slotDepthTooDeep']);
    // ...but not on a fretless board, where fret slots are not cut.
    expect(codes({ ...nylon, fretSlotDepth: 5, fretless: true })).toEqual([]);
  });

  it('validates the binding width only when blind binding is enabled', () => {
    expect(codes({ ...nylon, bindingWidth: 0 })).toEqual([]);
    expect(codes({ ...nylon, blindBinding: true, bindingWidth: 0 })).toEqual([
      'bindingWidth:mustBePositive',
    ]);
    expect(codes({ ...nylon, blindBinding: true, bindingWidth: 26 })).toEqual([
      'bindingWidth:bindingTooWide',
    ]);
  });

  it('validates fret lines only on fretless boards with lines enabled', () => {
    const fretless = { ...nylon, fretless: true, fretLines: true };
    expect(codes({ ...fretless, fretLineDepth: 6 })).toEqual(['fretLineDepth:slotDepthTooDeep']);
    expect(codes({ ...fretless, fretLineWidth: 0 })).toEqual(['fretLineWidth:mustBePositive']);
    expect(codes({ ...nylon, fretLineWidth: 0 })).toEqual([]);
  });

  it('requires the extra length to hold the last slot', () => {
    expect(codes({ ...nylon, extraLength: 0.3 })).toEqual(['extraLength:extraLengthTooShort']);
    expect(codes({ ...nylon, extraLength: 0.31 })).toEqual([]);
    // Fretless without lines has no slots, so no minimum applies.
    expect(codes({ ...nylon, extraLength: 0, fretless: true })).toEqual([]);
    expect(codes({ ...nylon, extraLength: 0.2, fretless: true, fretLines: true })).toEqual([
      'extraLength:extraLengthTooShort',
    ]);
  });

  it('rejects slots wider than the smallest fret spacing', () => {
    // 650 mm scale, 19 frets: spacing between fret 18 and 19 = 650·(2^(−18/12) − 2^(−19/12)) ≈ 12.898 mm.
    expect(codes({ ...nylon, fretSlotWidth: 12.95, extraLength: 20 })).toEqual([
      'fretSlotWidth:slotsOverlap',
    ]);
    expect(codes({ ...nylon, fretSlotWidth: 12.85, extraLength: 20 })).toEqual([]);
    expect(
      codes({ ...nylon, fretless: true, fretLines: true, fretLineWidth: 12.95, extraLength: 20 }),
    ).toEqual(['fretLineWidth:slotsOverlap']);
  });

  it('reports values in mm for message interpolation', () => {
    const [issue] = validateParams({ ...nylon, fretSlotDepth: 6 });
    expect(issue).toEqual({ field: 'fretSlotDepth', code: 'slotDepthTooDeep', values: { max: 5 } });
  });

  it('checks the string count, the number of gauges and that the gauges are positive', () => {
    const steel = paramsFromPreset('steel');
    const codes = (p: Partial<FretboardParams>) =>
      validateParams({ ...steel, ...p }).map((i) => `${i.field}:${i.code}`);
    expect(codes({ stringCount: 3, stringGauges: [0.3, 0.4, 0.6] })).toEqual([
      'stringCount:stringCountRange',
    ]);
    expect(codes({ stringCount: 9 })).toEqual(['stringCount:stringCountRange']);
    expect(codes({ stringCount: 5 })).toEqual(['stringGauges:gaugeCountMismatch']);
    expect(codes({ stringGauges: [0.3, 0.4, 0, 0.8, 1, 1.3] })).toEqual([
      'stringGauges:mustBePositive',
    ]);
  });

  it('rejects strings that touch, with either spacing', () => {
    // 35 mm between the outer strings: 7 mm per space, so 8 mm strings overlap.
    const fat = { stringGauges: [8, 8, 8, 8, 8, 8] };
    for (const stringSpacing of ['equal', 'compensated'] as const) {
      expect(validateParams(paramsFromPreset('steel', { ...fat, stringSpacing }))).toEqual([
        { field: 'stringGauges', code: 'stringsTooTight' },
      ]);
    }
  });
});
