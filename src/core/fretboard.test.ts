import { computeFretboard } from './fretboard';
import { paramsFromPreset } from './presets';

describe('computeFretboard', () => {
  it('derives the full geometry for a valid preset', () => {
    const r = computeFretboard(paramsFromPreset('steel'));
    if (!r.ok) throw new Error('expected ok');
    const g = r.geometry;
    expect(g.frets).toHaveLength(20);
    expect(g.slots).toHaveLength(20);
    expect(g.outline).toHaveLength(4);
    expect(g.length).toBeCloseTo(456.8377307044517, 9);
    expect(g.stations.nut).toEqual({ y: 0, width: 44, crownThickness: expect.closeTo(5.5958, 4) });
    expect(g.stations.twelfth.width).toBeCloseTo(54, 12);
    expect(g.stations.end.crownThickness).toBeCloseTo(6.0417, 4);
    expect(g.maxCrownThickness).toBeCloseTo(6.0417, 4);
  });

  it('returns the validation issues instead of geometry for invalid params', () => {
    const r = computeFretboard(paramsFromPreset('nylon', { scaleLength: -1 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.code).toBe('mustBePositive');
  });
});
