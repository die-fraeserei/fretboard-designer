import { CAM_CONFIG } from '../../config/cam';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import { halfWidthAt } from '../geometry/outline';
import { surfaceZ } from '../geometry/surface';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { buildFrontsideProgram, frontStockOutline } from './job';
import { nutSlotTop } from './ops/nutSlot';
import { containsPoint, distanceToBoundary } from './polygon';
import { postMasso } from './post/masso';
import { simulateGcode } from './sim/gcode';
import type { CamProgram, Move } from './toolpath';

const EPS = 1e-6;
const { nut } = CAM_CONFIG.fixture;
const toBoard = (m: { x: number; y: number }) => ({ x: m.x - nut.x, y: nut.y - m.y });

function geometryOf(p: FretboardParams): FretboardGeometry {
  const r = computeFretboard(p);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.geometry;
}

function programOf(p: FretboardParams): CamProgram {
  const r = buildFrontsideProgram(p, geometryOf(p));
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.program;
}

const feeds = (moves: Move[]) =>
  moves.filter((m): m is Extract<Move, { type: 'feed' }> => m.type === 'feed');

describe('F7 nut slot (iteration 16)', () => {
  const p = paramsFromPreset('steel', { nutSlot: true, zeroFret: true, zeroFretSlotDepth: 3 });
  const g = geometryOf(p);
  const slot = g.nutSlot!;
  const program = programOf(p);
  const f7 = program.sections.find((s) => s.id === 'F7')!;

  it('runs after the fret slots and before the contours, with T14, only with a nut slot', () => {
    expect(program.sections.map((s) => s.id)).toEqual(['F1b', 'F2', 'F7', 'F3', 'F4', 'F5', 'F6']);
    expect(f7.tool).toMatchObject({ number: 14, diameter: 2 });
    expect(programOf(paramsFromPreset('steel')).sections.map((s) => s.id)).not.toContain('F7');
  });

  it('steps down 2 mm at most, with a 0.5 mm finishing step to the flat bottom', () => {
    const zs = [...new Set(feeds(f7.moves).map((m) => m.z))].sort((a, b) => b - a);
    const top = nutSlotTop(p, slot);
    expect(zs.at(-1)).toBeCloseTo(slot.bottomZ, 9);
    expect(zs.at(-2)).toBeCloseTo(slot.bottomZ + 0.5, 9);
    const steps = [top, ...zs].slice(1).map((z, i) => [top, ...zs][i]! - z);
    expect(Math.max(...steps)).toBeLessThanOrEqual(2 + EPS);
    // 5.6 mm crown − 3 mm depth: 2 roughing levels (2 + 0.5…) and the finishing level.
    expect(zs.length).toBe(Math.ceil((top - slot.bottomZ - 0.5) / 2) + 1);
  });

  it('clears the slot up to the nut face and plunges outside the stock', () => {
    const r = 1;
    const cuts = feeds(f7.moves).map((m) => ({ ...toBoard(m), z: m.z }));
    const ys = cuts.map((c) => c.y);
    expect(Math.min(...ys)).toBeCloseTo(slot.yStart, 9);
    // The last pass leaves the wall: the tool edge exactly at the nut face.
    expect(Math.max(...ys)).toBeCloseTo(slot.yEnd - r, 9);
    // Passes span the whole width, beyond both edges.
    const hw = halfWidthAt(p, slot.yEnd);
    expect(Math.max(...cuts.map((c) => c.x))).toBeGreaterThan(hw + r);
    expect(Math.min(...cuts.map((c) => c.x))).toBeLessThan(-hw - r);
    // Every level starts with a plunge from the feed height, outside the front stock.
    const stock = frontStockOutline(g);
    const sim = simulateGcode(postMasso({ ...program, sections: [f7] }));
    expect(sim.errors).toEqual([]);
    const plunges = sim.segments.filter(
      (s) => !s.rapid && s.from.x === s.to.x && s.from.y === s.to.y && s.to.z < s.from.z,
    );
    expect(plunges.length).toBe(new Set(cuts.map((c) => c.z)).size);
    for (const s of plunges) {
      expect(containsPoint(s.to, stock)).toBe(false);
      expect(distanceToBoundary(s.to, stock)).toBeGreaterThanOrEqual(r);
    }
  });

  it('cuts the zero-fret slot in F2 at its own depth', () => {
    const f2 = program.sections.find((s) => s.id === 'F2')!;
    const atZero = feeds(f2.moves)
      .map((m) => ({ ...toBoard(m), z: m.z }))
      .filter((c) => Math.abs(c.y) < EPS && Math.abs(c.x) < 5);
    expect(atZero.length).toBeGreaterThan(0);
    const deepest = Math.min(...atZero.map((c) => c.z - surfaceZ(p, c.x, 0)));
    expect(deepest).toBeCloseTo(-3, 6);
  });

  it('reports a nut slot deeper than the flute length of T14', () => {
    const deep = paramsFromPreset('steel', { thickness: 8, nutSlot: true, nutSlotDepth: 7 });
    const r = buildFrontsideProgram(deep, geometryOf(deep));
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues.map((i) => [i.code, i.values?.number])).toEqual([
        ['slotDeeperThanFlute', 14],
      ]);
  });

  it('reports a head end that does not fit on the fixture', () => {
    const config = { ...CAM_CONFIG, fixture: { ...CAM_CONFIG.fixture, sizeY: nut.y + 5 } };
    const r = buildFrontsideProgram(p, g, { config });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues).toEqual([
        { code: 'boardExceedsFixtureHead', values: { length: 7.8, maxLength: 5 } },
      ]);
    }
  });

  it('leaves both walls when there is wood before the slot', () => {
    const q = paramsFromPreset('steel', { nutSlot: true, nutSlotExtension: 3 });
    const s = geometryOf(q).nutSlot!;
    const f7 = programOf(q).sections.find((x) => x.id === 'F7')!;
    const ys = feeds(f7.moves).map((m) => toBoard(m).y);
    expect(Math.min(...ys)).toBeCloseTo(s.yStart + 1, 9);
    expect(Math.max(...ys)).toBeCloseTo(s.yEnd - 1, 9);
  });
});
