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
    expect(codes({ ...nylon, extraLength: 0 })).toEqual([]);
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
    // Compound radius shrinking towards the body until it is smaller than the half width at the end.
    expect(codes({ ...steel, radiusAtNut: 300, radiusAt12: 100 })).toEqual([
      'radiusAt12:radiusTooSmall',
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

  it('reports values in mm for message interpolation', () => {
    const [issue] = validateParams({ ...nylon, fretSlotDepth: 6 });
    expect(issue).toEqual({ field: 'fretSlotDepth', code: 'slotDepthTooDeep', values: { max: 5 } });
  });
});
