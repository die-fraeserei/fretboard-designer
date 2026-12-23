import { describe, expect, it } from 'vitest';
import { edgePoint, fretLine } from './geometry/fan';
import type { FretboardParams, SideDotFret } from './params';
import { paramsFromPreset } from './presets';
import {
  dotCentres,
  fretAlongEdge,
  newSideDotFret,
  placedSideDots,
  standardSideDots,
  validateSideDots,
} from './sideDots';
import { completeParams } from './stringParams';

const steel = paramsFromPreset('steel');
const on = (p: FretboardParams, frets: SideDotFret[] = standardSideDots(p)): FretboardParams => ({
  ...p,
  sideDots: true,
  sideDotFrets: frets,
});
const codes = (p: FretboardParams) =>
  validateSideDots(p).map((i) => [i.fret, i.dot, i.field, i.code]);
const fret12 = (change: Partial<SideDotFret>) => ({ ...newSideDotFret(steel, 12, 2), ...change });

describe('side dots (iteration 24)', () => {
  it('fills the standard pattern for the frets the board has', () => {
    expect(standardSideDots(steel).map((f) => [f.fret, f.dots.length])).toEqual([
      [3, 1],
      [5, 1],
      [7, 1],
      [9, 1],
      [12, 2],
      [15, 1],
      [17, 1],
      [19, 1],
    ]);
    const bass24 = { ...steel, fretCount: 24 };
    expect(
      standardSideDots(bass24)
        .map((f) => f.fret)
        .slice(-2),
    ).toEqual([21, 24]);
    expect(standardSideDots(steel)[0]!.dots[0]).toEqual({
      diameter: 2,
      position: 'center',
      distance: 2.5,
      depth: null,
    });
  });

  it('is off in data from before iteration 24', () => {
    const { sideDots, sideDotFrets, ...old } = steel;
    void [sideDots, sideDotFrets];
    expect(completeParams(old)).toMatchObject({ sideDots: false, sideDotFrets: [] });
    expect(placedSideDots(steel)).toEqual([]);
  });

  it('places the dots along the bass edge: centred, left or right of the frets', () => {
    const a = fretAlongEdge(steel, 11);
    const b = fretAlongEdge(steel, 12);
    expect(dotCentres(steel, fret12({}))).toEqual([(a + b) / 2 - 2, (a + b) / 2 + 2]);
    expect(dotCentres(steel, fret12({ align: 'left', offset: 3 }))).toEqual([a + 3, a + 7]);
    expect(dotCentres(steel, fret12({ align: 'right', offset: 3 }))).toEqual([b - 7, b - 3]);
    // Along the edge: a little longer than along Y on the tapered board.
    const e = edgePoint(steel, fretLine(steel, 12), -1);
    expect(b).toBeGreaterThan(e.y);
    expect(b - e.y).toBeLessThan(0.05);
  });

  it('puts each dot on the bass edge at its height', () => {
    const p = on(steel, [
      {
        ...fret12({}),
        dots: [
          { diameter: 2, position: 'bottom', distance: 1.5, depth: null },
          { diameter: 3, position: 'front', distance: 2, depth: 2 },
        ],
      },
    ]);
    const [d1, d2] = placedSideDots(p);
    expect(d1).toMatchObject({ fret: 12, index: 0, z: 1.5, diameter: 2, depth: 2.5 });
    expect(d2).toMatchObject({ fret: 12, index: 1, z: 3, diameter: 3, depth: 2 });
    // On the edge: x is the bass half width there.
    expect(d1!.x).toBeLessThan(-26);
    expect(d1!.inward.x).toBeGreaterThan(0.99);
    expect(validateSideDots(p)).toEqual([]);
  });

  it('accepts the standard pattern on every preset', () => {
    for (const id of ['nylon', 'steel', 'steel-multiscale', 'bass', 'martin-d28'] as const) {
      const p = paramsFromPreset(id);
      expect(validateSideDots(on(p))).toEqual([]);
    }
  });

  it('keeps the tool size, the wood to the faces, the frets and between the dots', () => {
    const dot = (change: object) => ({
      ...fret12({}),
      dots: [{ diameter: 2, position: 'center' as const, distance: 2.5, depth: null, ...change }],
    });
    expect(codes(on(steel, [dot({ diameter: 0.8 })]))).toEqual([
      [12, 0, 'diameter', 'sideDotTooSmall'],
    ]);
    // 4.5 mm in a 5 mm edge: 0.25 mm of wood on each side.
    expect(codes(on(steel, [dot({ diameter: 4.5 })]))).toEqual([
      [12, 0, 'diameter', 'sideDotEdgeWall'],
    ]);
    expect(codes(on(steel, [dot({ position: 'bottom', distance: 1 })]))).toEqual([
      [12, 0, 'distance', 'sideDotEdgeWall'],
    ]);
    expect(codes(on(steel, [dot({ depth: 0.5 })]))).toEqual([
      [12, 0, 'depth', 'sideDotDepthRange'],
    ]);
    expect(codes(on(steel, [fret12({ align: 'left', offset: 1 })]))).toEqual([
      [12, undefined, 'offset', 'sideDotNearFret'],
    ]);
    expect(codes(on(steel, [fret12({ spacing: 2.2 })]))).toEqual([
      [12, undefined, 'spacing', 'sideDotsOverlap'],
    ]);
    expect(codes(on(steel, [fret12({}), fret12({})]))).toEqual([
      [12, undefined, 'fret', 'sideDotFretTwice'],
    ]);
  });

  it('ignores frets beyond the fret count', () => {
    const p = on(steel, [newSideDotFret(steel, 22)]);
    expect(validateSideDots(p)).toEqual([]);
    expect(placedSideDots(p)).toEqual([]);
  });
});
