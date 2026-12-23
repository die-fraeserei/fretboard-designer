import { describe, expect, it } from 'vitest';
import { CAM_CONFIG, type CamConfig } from '../config/cam';
import { camConfigFor, defaultJobParams } from './jobParams';
import { computeFretboard, type FretboardGeometry } from './fretboard';
import type { PinSettings } from './pins';
import {
  boardPins,
  effectivePinMode,
  gridPoints,
  gridRange,
  gridToBoard,
  gridToMachine,
  meshHoles,
  onGrid,
  pairY,
  pinDepthRange,
  pinSlotWarnings,
  validatePins,
} from './pins';
import { paramsFromPreset } from './presets';

const steel = paramsFromPreset('steel');
const nylon = paramsFromPreset('nylon');
function geometryOf(p = steel): FretboardGeometry {
  const r = computeFretboard(p);
  if (!r.ok) throw new Error('invalid');
  return r.geometry;
}
const g = geometryOf();
const configWith = (pins: Partial<PinSettings>): CamConfig =>
  camConfigFor({ ...defaultJobParams(), ...pins });
const pinsOf = (pins: Partial<PinSettings>) => boardPins(g, configWith(pins));
const issuesOf = (pins: Partial<PinSettings>, p = steel, geo = g) => {
  const config = configWith(pins);
  return validatePins(config.pins, p, geo, config).map((i) => [i.field, i.code]);
};

describe('index pins', () => {
  it('uses the fixture pins by default', () => {
    const pins = boardPins(g, CAM_CONFIG);
    expect(pins.mode).toBe('default');
    expect(pins.diameter).toBe(6);
    expect(pins.depth).toBe(3.5);
    expect(pins.positions).toHaveLength(4);
    const near = pins.positions.find((p) => p.x < 0 && p.y < 100)!;
    expect(near.x).toBeCloseTo(-13, 6);
    expect(near.y).toBeCloseTo(13.65, 6);
  });

  it('has no pins in the "none" mode', () => {
    expect(pinsOf({ pinMode: 'none' }).positions).toEqual([]);
    expect(issuesOf({ pinMode: 'none', pinDepth: 99 })).toEqual([]);
  });

  it('puts fret pairs midway between both frets, on both sides of the centerline', () => {
    const pins = pinsOf({
      pinMode: 'pairs',
      pinPairs: [
        { fretA: 0, fretB: 1, distance: 10 },
        { fretA: 12, fretB: 11, distance: 12 },
      ],
    });
    const f = (n: number) => g.frets.find((x) => x.number === n)!.y;
    expect(pins.positions).toEqual([
      { x: 10, y: f(1) / 2 },
      { x: -10, y: f(1) / 2 },
      { x: 12, y: (f(11) + f(12)) / 2 },
      { x: -12, y: (f(11) + f(12)) / 2 },
    ]);
    expect(pairY(g, { fretA: 0, fretB: 0, distance: 0 })).toBe(0);
  });

  it('takes free positions as they are', () => {
    const pinPositions = [
      { x: 5, y: 40 },
      { x: -8, y: 300 },
      { x: 0, y: 380 },
    ];
    expect(pinsOf({ pinMode: 'free', pinPositions }).positions).toEqual(pinPositions);
    expect(issuesOf({ pinMode: 'free', pinPositions })).toEqual([]);
  });

  it('limits the depth to 1.5 mm … edge thickness − 1.5 mm', () => {
    expect(pinDepthRange(6)).toEqual({ min: 1.5, max: 4.5 });
    expect(issuesOf({ pinDepth: 1.4 })).toEqual([['pinDepth', 'pinDepthRange']]);
    expect(issuesOf({ pinDepth: steel.thickness - 1.4 })).toEqual([['pinDepth', 'pinDepthRange']]);
    expect(issuesOf({ pinDepth: 1.5 })).toEqual([]);
  });

  it('checks the frets of each pair', () => {
    const pair = (fretA: number, fretB: number, distance = 10) => ({
      pinMode: 'pairs' as const,
      pinPairs: [
        { fretA, fretB, distance },
        { fretA: 11, fretB: 12, distance: 12 },
      ],
    });
    expect(issuesOf(pair(0, steel.fretCount + 1))).toEqual([['pinPair0', 'pinFretRange']]);
    expect(issuesOf(pair(1.5, 2))).toEqual([['pinPair0', 'pinFretRange']]);
    expect(issuesOf(pair(3, 3))).toEqual([['pinPair0', 'pinFretsEqual']]);
    expect(issuesOf(pair(0, 1, -2))).toEqual([['pinPair0', 'mustNotBeNegative']]);
    expect(issuesOf(pair(0, 1, 30))).toEqual([['pinPair0', 'pinOutsideBoard']]);
    // Closer than 2r + 1 mm to its partner across the centerline.
    expect(issuesOf(pair(0, 1, 3.4))).toEqual([['pinPair0', 'pinsOverlap']]);
  });

  it('keeps free pins inside the board and apart', () => {
    const free = (pinPositions: { x: number; y: number }[]) => ({
      pinMode: 'free' as const,
      pinPositions,
    });
    expect(issuesOf(free([{ x: 0, y: 2 }]))).toEqual([['pin0', 'pinOutsideBoard']]);
    expect(issuesOf(free([{ x: 0, y: g.end + 1 }]))).toEqual([['pin0', 'pinOutsideBoard']]);
    expect(issuesOf(free([{ x: 23, y: 100 }]))).toEqual([['pin0', 'pinOutsideBoard']]);
    expect(
      issuesOf(
        free([
          { x: 0, y: 100 },
          { x: 0, y: 106.5 },
        ]),
      ),
    ).toEqual([['pin1', 'pinsOverlap']]);
    expect(
      issuesOf(
        free([
          { x: 0, y: 100 },
          { x: 0, y: 107 },
        ]),
      ),
    ).toEqual([]);
  });

  it('warns about pins under a fret slot with too little wood', () => {
    // The default rear pins lie under slot 14 on the steel preset.
    const warnings = pinSlotWarnings(steel, g, boardPins(g, CAM_CONFIG));
    expect(warnings.map((w) => [w.pin, w.fret])).toEqual([
      [2, 14],
      [3, 14],
    ]);
    expect(warnings[0]!.wood).toBeLessThan(0);
    // Between two frets there is nothing to warn about.
    const between = pinsOf({ pinMode: 'pairs' });
    expect(pinSlotWarnings(steel, g, between)).toEqual([]);
    const gn = geometryOf(nylon);
    expect(pinSlotWarnings(nylon, gn, boardPins(gn, CAM_CONFIG))).toEqual([]);
  });

  it('turns the pins into blind holes of the mesh', () => {
    const pins = pinsOf({ pinMode: 'free', pinPositions: [{ x: 4, y: 50 }], pinDepth: 3 });
    expect(meshHoles(pins)).toEqual([{ x: 4, y: 50, radius: 3, depth: 3 }]);
  });
});

describe('grid pins (iteration 23)', () => {
  const fixture = CAM_CONFIG.fixture;

  it('centres the 10 mm grid on the fixture, with a hole at the centre', () => {
    expect(gridRange(fixture)).toEqual({ cols: 7, rows: 26 });
    expect(gridPoints(fixture)).toHaveLength(15 * 53);
    expect(gridToMachine(fixture, { col: 0, row: 0 })).toEqual({ x: 75, y: 267.255 });
    expect(gridToMachine(fixture, { col: -7, row: 26 })).toEqual({ x: 5, y: 527.255 });
    // The centre column is the centerline (the nut lies at X 75).
    expect(gridToBoard(fixture, { col: 1, row: 21 })).toEqual({ x: 10, y: 17.255 });
    expect(onGrid(fixture, { col: 7, row: -26 })).toBe(true);
    expect(onGrid(fixture, { col: 8, row: 0 })).toBe(false);
    expect(onGrid(fixture, { col: 0.5, row: 0 })).toBe(false);
  });

  it('uses the picked grid points with the grid pin diameter and tool', () => {
    const pins = pinsOf({ pinMode: 'grid' });
    expect(pins.mode).toBe('grid');
    expect(pins.diameter).toBe(3);
    expect(pins.tool).toEqual({ number: 3, diameter: 3 });
    expect(pins.positions).toEqual([
      { x: -10, y: 17.255 },
      { x: 10, y: 17.255 },
      { x: -10, y: 347.255 },
      { x: 10, y: 347.255 },
    ]);
    expect(issuesOf({ pinMode: 'grid' })).toEqual([]);
  });

  it('stays available on fanned boards', () => {
    expect(effectivePinMode('grid', { fanned: true })).toBe('grid');
    expect(effectivePinMode('free', { fanned: true })).toBe('default');
  });

  it('needs 2 to 8 points on the board', () => {
    expect(issuesOf({ pinMode: 'grid', pinGrid: [{ col: 0, row: 0 }] })).toEqual([
      ['pinGrid', 'pinGridCount'],
    ]);
    // Column 3 is 30 mm from the centerline, beyond the edge of the steel board.
    expect(
      issuesOf({
        pinMode: 'grid',
        pinGrid: [
          { col: 0, row: 0 },
          { col: 3, row: 0 },
        ],
      }),
    ).toEqual([['pin1', 'pinOutsideBoard']]);
  });
});
