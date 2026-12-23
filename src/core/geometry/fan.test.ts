import fc from 'fast-check';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { validateParams } from '../validation';
import {
  edgePoint,
  fanAngle,
  fretLine,
  fretPoints,
  isFanned,
  lineY,
  scaleFraction,
  scaleLayout,
} from './fan';
import { frets } from './frets';
import { endLine, halfWidthAt, outline, startLine, twelfthFretY } from './outline';
import { fretDistance } from './scale';
import { strings } from './strings';

const fanned = () => paramsFromPreset('steel-multiscale');

describe('fanned frets (iteration 22)', () => {
  it('leaves a single-scale board unchanged: perpendicular frets at the 12-TET distances', () => {
    const p = paramsFromPreset('steel');
    expect(isFanned(p)).toBe(false);
    for (let n = 0; n <= p.fretCount; n++) {
      expect(fretLine(p, n)).toEqual({ y: fretDistance(p.scaleLength, n), slope: 0 });
    }
    expect(twelfthFretY(p)).toBe(p.scaleLength / 2);
  });

  it('treats a multiscale board with equal scales like a single-scale board', () => {
    const p = { ...paramsFromPreset('steel'), multiscale: true, scaleBass: 645, scaleTreble: 645 };
    expect(isFanned(p)).toBe(false);
    expect(fretLine(p, 5)).toEqual({ y: fretDistance(645, 5), slope: 0 });
  });

  it('puts the nut through y = 0 on the centreline and the perpendicular fret square', () => {
    const p = fanned();
    expect(isFanned(p)).toBe(true);
    expect(fretLine(p, 0).y).toBeCloseTo(0, 9);
    expect(fretLine(p, p.perpendicularFret).slope).toBeCloseTo(0, 12);
    const { bass, treble } = fretPoints(p, p.perpendicularFret);
    expect(bass.y).toBeCloseTo(treble.y, 9);
  });

  it('staggers the nut by f(k) × (bass − treble) along Y', () => {
    const p = fanned();
    const { bassNut, trebleNut } = scaleLayout(p);
    expect(trebleNut - bassNut).toBeCloseTo(scaleFraction(7) * (673.1 - 647.7), 9);
    expect(trebleNut - bassNut).toBeCloseTo(8.45, 2);
  });

  it('places every fret at nut + f(n) × scale on both outer strings', () => {
    const p = fanned();
    const nut = fretPoints(p, 0);
    for (let n = 1; n <= p.fretCount; n++) {
      const { bass, treble } = fretPoints(p, n);
      expect(bass.y - nut.bass.y).toBeCloseTo(fretDistance(673.1, n), 9);
      expect(treble.y - nut.treble.y).toBeCloseTo(fretDistance(647.7, n), 9);
      // The points lie on the outer strings (the edges offset by the edge distances) …
      expect(bass.x).toBeCloseTo(-halfWidthAt(p, bass.y) + p.edgeToBassString, 9);
      expect(treble.x).toBeCloseTo(halfWidthAt(p, treble.y) - p.edgeToTrebleString, 9);
      // … and on the fret line.
      const line = fretLine(p, n);
      expect(lineY(line, bass.x)).toBeCloseTo(bass.y, 9);
      expect(lineY(line, treble.x)).toBeCloseTo(treble.y, 9);
    }
    const saddle = fretPoints(p, Infinity);
    expect(saddle.bass.y - nut.bass.y).toBeCloseTo(673.1, 9);
    expect(saddle.treble.y - nut.treble.y).toBeCloseTo(647.7, 9);
  });

  it('tapers the width from the nut to where the 12th fret crosses the centreline', () => {
    const p = fanned();
    expect(lineY(fretLine(p, 12), 0)).toBeCloseTo(twelfthFretY(p), 9);
    expect(halfWidthAt(p, twelfthFretY(p)) * 2).toBeCloseTo(p.widthAt12, 9);
  });

  it('fans the frets in opposite directions before and after the perpendicular fret', () => {
    const p = fanned();
    const f = frets(p);
    // Treble side toward the body (+Y) before fret 7: the treble end of the nut lies further along.
    expect(fretLine(p, 0).slope).toBeGreaterThan(0);
    expect(f[0]!.slope).toBeGreaterThan(0);
    expect(f[p.fretCount - 1]!.slope).toBeLessThan(0);
    for (let i = 1; i < f.length; i++) expect(f[i]!.slope).toBeLessThan(f[i - 1]!.slope);
    expect(fanAngle(fretLine(p, 0))).toBeCloseTo(13.5, 0);
  });

  it('slants the head end parallel to the nut and the body end parallel to the last fret', () => {
    const p = fanned();
    const [bh, th, tb, bb] = outline(p);
    const nut = fretLine(p, 0);
    const last = fretLine(p, p.fretCount);
    expect((th!.y - bh!.y) / (th!.x - bh!.x)).toBeCloseTo(nut.slope, 9);
    expect((tb!.y - bb!.y) / (tb!.x - bb!.x)).toBeCloseTo(last.slope, 9);
    expect(endLine(p).y - last.y).toBeCloseTo(p.extraLength, 9);
    expect(startLine(p).y).toBe(0);
    // The corners lie on the edges.
    for (const c of [bh!, th!, tb!, bb!]) expect(Math.abs(c.x)).toBeCloseTo(halfWidthAt(p, c.y), 9);
  });

  it('runs the outer strings through the fret points, inner strings between the slanted ends', () => {
    const p = fanned();
    const s = strings(p);
    const bass = s[s.length - 1]!.line;
    const { bass: b5 } = fretPoints(p, 5);
    // The bass string passes through its fret point.
    const t = (b5.y - bass.a.y) / (bass.b.y - bass.a.y);
    expect(bass.a.x + t * (bass.b.x - bass.a.x)).toBeCloseTo(b5.x, 9);
    // Every string starts on the head end and ends on the body end.
    for (const { line } of s) {
      expect(lineY(startLine(p), line.a.x)).toBeCloseTo(line.a.y, 9);
      expect(lineY(endLine(p), line.b.x)).toBeCloseTo(line.b.y, 9);
    }
  });

  it('finds the edge point of a slanted line exactly', () => {
    const p = fanned();
    const line = fretLine(p, 20);
    for (const side of [-1, 1] as const) {
      const e = edgePoint(p, line, side, 2);
      expect(side * e.x).toBeCloseTo(halfWidthAt(p, e.y) - 2, 9);
      expect(lineY(line, e.x)).toBeCloseTo(e.y, 9);
    }
  });

  it('property: the nut crosses y = 0 and fret k is perpendicular on every valid board', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        expect(fretLine(p, 0).y).toBeCloseTo(0, 6);
        if (p.multiscale) expect(fretLine(p, p.perpendicularFret).slope).toBeCloseTo(0, 9);
        expect(lineY(fretLine(p, 12), 0)).toBeCloseTo(twelfthFretY(p), 6);
      }),
    );
  });
});

describe('multiscale validation (iteration 22)', () => {
  it('accepts the multiscale preset', () => {
    expect(validateParams(fanned())).toEqual([]);
  });

  it('ignores the hidden single scale length', () => {
    expect(validateParams({ ...fanned(), scaleLength: 0 })).toEqual([]);
  });

  it('requires a bass scale at least as long as the treble scale', () => {
    expect(validateParams({ ...fanned(), scaleBass: 640 })).toContainEqual({
      field: 'scaleBass',
      code: 'bassScaleShorter',
    });
  });

  it('requires positive scales', () => {
    expect(validateParams({ ...fanned(), scaleTreble: 0 })).toContainEqual({
      field: 'scaleTreble',
      code: 'mustBePositive',
    });
  });

  it('keeps the perpendicular fret between the nut and the last fret', () => {
    expect(validateParams({ ...fanned(), perpendicularFret: 21 })).toContainEqual({
      field: 'perpendicularFret',
      code: 'perpendicularFretRange',
      values: { min: 0, max: 20 },
    });
    expect(validateParams({ ...fanned(), perpendicularFret: 1.5 })).toHaveLength(1);
  });

  it('rejects fans steeper than limits.json allows (45°)', () => {
    const issues = validateParams({ ...fanned(), scaleBass: 800, perpendicularFret: 0 });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ field: 'scaleBass', code: 'fanTooSteep' });
    expect(issues[0]!.values!.angle).toBeGreaterThan(45);
  });
});
