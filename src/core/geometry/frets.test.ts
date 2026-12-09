import fc from 'fast-check';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { fretDistance, frets } from './frets';
import { halfWidthAt } from './outline';

describe('fretDistance (12-TET)', () => {
  it.each([
    [650, 1, 36.48169675689928],
    [650, 12, 325],
    [650, 19, 433.0885236973694],
    [645, 1, 36.20106832030774],
    [645, 20, 441.8377307044517],
  ])('scale %d, fret %d → %f mm', (scale, n, expected) => {
    expect(fretDistance(scale, n)).toBeCloseTo(expected, 9);
  });

  it('places the 24th fret at 3/4 of the scale and fret 0 at the nut', () => {
    expect(fretDistance(648, 24)).toBeCloseTo(486, 9);
    expect(fretDistance(648, 0)).toBe(0);
  });
});

describe('frets', () => {
  it('creates one fret per fret count, numbered 1…N', () => {
    const f = frets(paramsFromPreset('nylon'));
    expect(f).toHaveLength(19);
    expect(f.map((x) => x.number)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
  });

  it('stores each fret as a line from the bass edge to the treble edge, perpendicular to the centerline', () => {
    const p = paramsFromPreset('steel');
    for (const f of frets(p)) {
      const hw = halfWidthAt(p, f.y);
      expect(f.line.a).toEqual({ x: -hw, y: f.y });
      expect(f.line.b).toEqual({ x: hw, y: f.y });
    }
  });

  it('property: frets are strictly increasing, inside the scale, and spacing shrinks', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        const ys = frets(p).map((f) => f.y);
        for (let i = 0; i < ys.length; i++) {
          expect(ys[i]).toBeGreaterThan(i === 0 ? 0 : ys[i - 1]!);
          expect(ys[i]).toBeLessThan(p.scaleLength);
          if (i >= 2) expect(ys[i]! - ys[i - 1]!).toBeLessThan(ys[i - 1]! - ys[i - 2]!);
        }
      }),
    );
  });
});
