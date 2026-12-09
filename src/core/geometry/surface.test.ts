import fc from 'fast-check';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { boardLength, halfWidthAt } from './outline';
import {
  crownRiseAt,
  crownThicknessAt,
  maxCrownThickness,
  radiusAt,
  sagitta,
  surfaceZ,
} from './surface';

describe('surface / radius', () => {
  const nylon = paramsFromPreset('nylon');
  const steel = paramsFromPreset('steel');

  it('computes the sagitta', () => {
    expect(sagitta(406.5, 22)).toBeCloseTo(0.5957625251985519, 12);
    expect(sagitta(null, 22)).toBe(0);
    expect(sagitta(10, 10)).toBe(10); // half circle
  });

  it('treats a flat board as flat: z = T everywhere', () => {
    expect(radiusAt(nylon, 100)).toBeNull();
    for (const [x, y] of [
      [0, 0],
      [-20, 100],
      [30, 440],
    ] as const) {
      expect(surfaceZ(nylon, x, y)).toBe(5);
    }
    expect(maxCrownThickness(nylon)).toBe(5);
  });

  it('measures thickness at the edges: steel preset crown at the nut is T + 0.596', () => {
    expect(surfaceZ(steel, -22, 0)).toBeCloseTo(5, 12);
    expect(surfaceZ(steel, 22, 0)).toBeCloseTo(5, 12);
    expect(surfaceZ(steel, 0, 0)).toBeCloseTo(5.5957625251985519, 12);
    expect(crownThicknessAt(steel, 0)).toBeCloseTo(5.5957625251985519, 12);
  });

  it('crown grows towards the body as the board widens (constant radius)', () => {
    const yEnd = boardLength(steel);
    expect(crownRiseAt(steel, yEnd)).toBeCloseTo(1.041687307231939, 9);
    expect(maxCrownThickness(steel)).toBeCloseTo(5 + 1.041687307231939, 9);
  });

  it('interpolates a compound radius linearly and extrapolates beyond the 12th fret', () => {
    const p = paramsFromPreset('steel', { radiusAtNut: 254, radiusAt12: 406.4 });
    expect(radiusAt(p, 0)).toBe(254);
    expect(radiusAt(p, 322.5)).toBeCloseTo(406.4, 12);
    expect(radiusAt(p, 645)).toBeCloseTo(558.8, 9);
  });

  it('property: z = T at both edges, max on the centerline, symmetric', () => {
    fc.assert(
      fc.property(validParamsArb, fc.double({ min: 0, max: 1, noNaN: true }), (p, t) => {
        const y = t * boardLength(p);
        const hw = halfWidthAt(p, y);
        expect(surfaceZ(p, -hw, y)).toBeCloseTo(p.thickness, 9);
        expect(surfaceZ(p, hw, y)).toBeCloseTo(p.thickness, 9);
        expect(surfaceZ(p, 0, y)).toBeGreaterThanOrEqual(surfaceZ(p, hw * 0.5, y));
        expect(surfaceZ(p, hw * 0.3, y)).toBeCloseTo(surfaceZ(p, -hw * 0.3, y), 12);
      }),
    );
  });
});
