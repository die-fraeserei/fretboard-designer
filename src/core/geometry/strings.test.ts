import { paramsFromPreset } from '../presets';
import { boardLength } from './outline';
import { minStringGap, outerStrings, stringCentres, strings } from './strings';

describe('outerStrings', () => {
  it('keeps the configured edge distances along the whole board', () => {
    const p = paramsFromPreset('steel', { edgeToBassString: 4, edgeToTrebleString: 3 });
    const s = outerStrings(p);
    const yEnd = boardLength(p);
    expect(s.bass.a).toEqual({ x: -22 + 4, y: 0 });
    expect(s.treble.a).toEqual({ x: 22 - 3, y: 0 });
    expect(s.bass.b.y).toBe(yEnd);
    // String spread grows by exactly the board's width growth.
    const spreadNut = s.treble.a.x - s.bass.a.x;
    const spreadEnd = s.treble.b.x - s.bass.b.x;
    expect(spreadNut).toBeCloseTo(44 - 7, 12);
    expect(spreadEnd - spreadNut).toBeCloseTo((10 * yEnd) / 322.5, 9);
  });

  it('places the bass string on the −X side and the treble string on the +X side', () => {
    const s = outerStrings(paramsFromPreset('nylon'));
    expect(s.bass.a.x).toBeLessThan(0);
    expect(s.treble.a.x).toBeGreaterThan(0);
  });
});

describe('stringCentres', () => {
  it('spreads equal centre-to-centre distances', () => {
    expect(stringCentres(-10, 10, [1, 1, 1, 1, 1], 'equal')).toEqual([-10, -5, 0, 5, 10]);
  });

  it('leaves equal gaps between the string surfaces when compensated', () => {
    const d = [2, 1, 1, 0.5];
    const xs = stringCentres(0, 12, d, 'compensated');
    const gaps = xs.slice(1).map((x, i) => x - xs[i]! - d[i]! / 2 - d[i + 1]! / 2);
    // (12 − 1 − 0.25 − 1 − 1) / 3 for every gap
    for (const gap of gaps) expect(gap).toBeCloseTo(8.75 / 3, 12);
    expect(xs[0]).toBe(0);
    expect(xs[3]).toBe(12);
  });
});

describe('strings', () => {
  it('numbers the strings from the treble side and keeps the outer strings at the edge distances', () => {
    const p = paramsFromPreset('steel');
    const s = strings(p);
    const outer = outerStrings(p);
    expect(s.map((x) => x.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s.map((x) => x.gauge)).toEqual(p.stringGauges);
    expect(s[0]!.line).toEqual(outer.treble);
    expect(s[5]!.line).toEqual(outer.bass);
    // Treble (string 1) on +X, decreasing towards the bass.
    const xs = s.map((x) => x.line.a.x);
    expect(xs).toEqual([...xs].sort((a, b) => b - a));
  });

  it('moves the inner strings when compensated, but not the outer ones', () => {
    const equal = strings(paramsFromPreset('steel'));
    const comp = strings(paramsFromPreset('steel', { stringSpacing: 'compensated' }));
    expect(comp[0]!.line).toEqual(equal[0]!.line);
    expect(comp[5]!.line).toEqual(equal[5]!.line);
    // Thick bass strings take more room: the inner strings shift towards the treble side.
    expect(comp[3]!.line.a.x).toBeGreaterThan(equal[3]!.line.a.x);
  });

  it('measures the smallest gap between neighbouring strings', () => {
    const p = paramsFromPreset('bass');
    expect(minStringGap(p)).toBeGreaterThan(5);
    expect(minStringGap({ ...p, stringGauges: [12, 12, 12, 12] })).toBeLessThan(0);
  });
});
