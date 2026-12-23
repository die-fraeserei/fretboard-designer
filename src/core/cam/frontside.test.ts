import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAM_CONFIG } from '../../config/cam';
import { CAM_STRATEGY, toolByNumber } from '../../config/camStrategy';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import { lineY } from '../geometry/fan';
import { halfWidthAt } from '../geometry/outline';
import { surfaceZ } from '../geometry/surface';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { buildFrontsideProgram, frontStockOutline, frontStockTop } from './job';
import { ballTipZ } from './ops/frontside';
import { containsPoint, distanceToBoundary, offsetConvex } from './polygon';
import { ALLOWED_CODES, postMasso } from './post/masso';
import { simulateGcode, type SimSegment } from './sim/gcode';
import type { CamProgram } from './toolpath';

const EPS = 1e-3;
const { nut } = CAM_CONFIG.fixture;
const frontOps = CAM_STRATEGY.setups[1]!.operations;
const opById = (id: string) => frontOps.find((o) => o.id === id)!;
const ball = toolByNumber(opById('F1b').tool);
const rb = ball.diameter / 2;
const endMill = toolByNumber(opById('F3').tool);
const re = endMill.diameter / 2;

function geometryOf(p: FretboardParams): FretboardGeometry {
  const res = computeFretboard(p);
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return res.geometry;
}

function programOf(p: FretboardParams): CamProgram {
  const res = buildFrontsideProgram(p, geometryOf(p));
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return res.program;
}

/** Simulated segments of one section, posted on its own (finite moves only). */
function sectionSegments(program: CamProgram, id: string): SimSegment[] {
  const nc = postMasso({ ...program, sections: program.sections.filter((s) => s.id === id) });
  const sim = simulateGcode(nc);
  expect(sim.errors).toEqual([]);
  return sim.segments.filter((s) => [s.from.x, s.from.y, s.to.x, s.to.y].every(Number.isFinite));
}

const toBoard = (pt: { x: number; y: number }) => ({ x: pt.x - nut.x, y: nut.y - pt.y });

/** Target surface of F1b: the radius, continued beyond the board edges. */
const target = surfaceZ;

const flat = (): FretboardParams => paramsFromPreset('nylon');
const radiused = (): FretboardParams => paramsFromPreset('steel');

describe('frontside program', () => {
  it('runs surfacing, slots and contours in order, by board type', () => {
    expect(programOf(radiused()).sections.map((s) => s.id)).toEqual([
      'F1b',
      'F2',
      'F3',
      'F4',
      'F5',
      'F6',
    ]);
    expect(programOf(flat()).sections.map((s) => s.id)).toEqual([
      'F1a',
      'F2',
      'F3',
      'F4',
      'F5',
      'F6',
    ]);
  });

  it('uses only allowed codes, cuts with the spindle on and rapids above the stock', () => {
    for (const p of [flat(), radiused()]) {
      const g = geometryOf(p);
      const sim = simulateGcode(postMasso(programOf(p)));
      expect(sim.errors).toEqual([]);
      expect(sim.codes.filter((c) => !(ALLOWED_CODES as readonly string[]).includes(c))).toEqual(
        [],
      );
      const top = frontStockTop(g);
      for (const s of sim.segments) {
        if (!s.rapid) expect(s.spindleOn).toBe(true);
        const xy = s.from.x !== s.to.x || s.from.y !== s.to.y;
        if (s.rapid && xy && Number.isFinite(s.to.x) && Number.isFinite(s.from.x)) {
          expect(Math.min(s.from.z, s.to.z)).toBeGreaterThanOrEqual(top + 1 - EPS);
        }
      }
    }
  });
});

describe('F1a: facing a flat board', () => {
  it('faces the front stock to the edge thickness in levels of 0.5', () => {
    const p = flat();
    const g = geometryOf(p);
    const cuts = sectionSegments(programOf(p), 'F1a').filter((s) => !s.rapid);
    const levels = [...new Set(cuts.map((s) => s.to.z))].sort((a, b) => b - a);
    const top = frontStockTop(g);
    expect(levels.at(-1)).toBeCloseTo(p.thickness, 3);
    expect(levels.length).toBe(Math.ceil((top - p.thickness) / 0.5 - 1e-9));
    const steps = [top, ...levels].slice(1).map((z, i) => [top, ...levels][i]! - z);
    for (const d of steps) expect(d).toBeLessThanOrEqual(0.5 + EPS);

    // The face mill sweeps the whole front stock at the last level.
    const r = toolByNumber(opById('F1a').tool).diameter / 2;
    const xs = cuts
      .filter((s) => s.to.z === levels.at(-1) && s.from.x === s.to.x)
      .map((s) => s.to.x);
    for (const pt of frontStockOutline(g)) {
      expect(xs.some((x) => Math.abs(x - pt.x) <= r - 1)).toBe(true);
    }
  });
});

describe('F1b: radius surfacing', () => {
  it('rests the ball exactly on the target surface (drop cutter)', () => {
    const p = radiused();
    for (const y of [0, 200, 450]) {
      for (let xc = -40; xc <= 40; xc += 0.37) {
        const tip = ballTipZ(p, xc, y, rb);
        let gap = Infinity;
        for (let k = -400; k <= 400; k++) {
          const x = xc + (rb * k) / 400;
          const ballZ = tip + rb - Math.sqrt(Math.max(0, rb * rb - (x - xc) ** 2));
          gap = Math.min(gap, ballZ - target(p, x, y));
        }
        expect(gap).toBeGreaterThanOrEqual(-1e-9);
        expect(gap).toBeLessThan(2e-4);
      }
    }
  });

  function surfaceErrors(p: FretboardParams): string[] {
    const segs = sectionSegments(programOf(p), 'F1b').filter(
      (s) => !s.rapid && s.from.x === s.to.x,
    );
    const L = geometryOf(p).length;
    const out: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const y = (L * i) / 40;
      const hw = halfWidthAt(p, y);
      for (let j = 0; j <= 30; j++) {
        const x = -hw + (2 * hw * j) / 30;
        const m = { x: nut.x + x, y: nut.y - y };
        let low = Infinity;
        for (const s of segs) {
          const dx = m.x - s.from.x;
          if (Math.abs(dx) >= rb) continue;
          const [ya, yb] = [s.from.y, s.to.y];
          if (m.y < Math.min(ya, yb) - EPS || m.y > Math.max(ya, yb) + EPS) continue;
          const t = yb === ya ? 0 : (m.y - ya) / (yb - ya);
          const z = s.from.z + t * (s.to.z - s.from.z);
          low = Math.min(low, z + rb - Math.sqrt(rb * rb - dx * dx));
        }
        const z = surfaceZ(p, x, y);
        // Gouge: rounding to 0.001 plus the chord tolerance of the simplified passes.
        if (low < z - 0.004) out.push(`gouge ${z - low} at (${x}, ${y})`);
        // Scallop of a 0.75 stepover with an 8 mm ball is 0.018 mm.
        if (low > z + 0.022) out.push(`material left ${low - z} at (${x}, ${y})`);
      }
    }
    return out;
  }

  it('finishes the radius without gouging or leaving material', () => {
    expect(surfaceErrors(radiused())).toEqual([]);
    expect(surfaceErrors({ ...radiused(), radiusAtNut: 184, radiusAt12: 305 })).toEqual([]);
  });

  it('keeps the tool centre within the outline plus the boundary offset', () => {
    for (const p of [radiused(), { ...radiused(), radiusAtNut: 184, radiusAt12: 305 }]) {
      const g = geometryOf(p);
      const offset = opById('F1b').boundaryOffset!;
      const boundary = offsetConvex(g.outline, offset).map((q) => ({
        x: nut.x + q.x,
        y: nut.y - q.y,
      }));
      const cuts = sectionSegments(programOf(p), 'F1b').filter((s) => !s.rapid);
      for (const s of cuts) {
        // Segments are straight and the boundary is convex: checking the end points suffices.
        const inside = containsPoint(s.to, boundary) || distanceToBoundary(s.to, boundary) < EPS;
        expect(inside, `line ${s.line}`).toBe(true);
      }
      // The passes reach the boundary on both sides (within one stepover).
      const xs = cuts.map((s) => s.to.x - nut.x);
      const reach = halfWidthAt(p, g.length) + offset - opById('F1b').stepover!;
      expect(Math.min(...xs)).toBeLessThan(-reach);
      expect(Math.max(...xs)).toBeGreaterThan(reach);
    }
  });

  it('enters with a single plunge and otherwise moves only sideways', () => {
    const segs = sectionSegments(programOf(radiused()), 'F1b').filter((s) => !s.rapid);
    const plunges = segs.filter((s) => s.from.x === s.to.x && s.from.y === s.to.y);
    expect(plunges).toHaveLength(1);
    expect(plunges[0]).toBe(segs[0]);
    expect(plunges[0]!.feed).toBe(opById('F1b').feeds.plunge);
  });
});

describe('F3–F6: outline contours', () => {
  /**
   * How far a board point lies beyond the head end or the body end (perpendicular to the end, which is
   * slanted on a fanned board, iteration 22); negative between them.
   */
  function beyondEnds(g: FretboardGeometry, b: { x: number; y: number }): number {
    const before = (lineY(g.startLine, b.x) - b.y) / Math.hypot(1, g.startLine.slope);
    const after = (b.y - lineY(g.endLine, b.x)) / Math.hypot(1, g.endLine.slope);
    return Math.max(before, after);
  }

  function contourErrors(p: FretboardParams): string[] {
    const g = geometryOf(p);
    const program = programOf(p);
    const board = g.outline.map((pt) => ({ x: nut.x + pt.x, y: nut.y - pt.y }));
    const rough = frontStockOutline(g);
    const out: string[] = [];
    for (const id of ['F3', 'F4', 'F5', 'F6']) {
      const op = opById(id);
      const cuts = sectionSegments(program, id).filter((s) => !s.rapid);
      const zs = [...new Set(cuts.map((s) => s.to.z))].sort((a, b) => b - a);
      if (Math.abs(zs.at(-1)! - op.depth.bottomOffset) > EPS)
        out.push(`${id}: bottom ${zs.at(-1)}`);
      const steps = [frontStockTop(g), ...zs];
      for (let i = 1; i < steps.length; i++) {
        if (steps[i - 1]! - steps[i]! > (op.depth.stepdown as number) + EPS) {
          out.push(`${id}: stepdown ${steps[i - 1]! - steps[i]!}`);
        }
      }
      for (const s of cuts) {
        // Never closer to the board than the tool radius (sampled along the cut).
        for (let k = 0; k <= 20; k++) {
          const pt = {
            x: s.from.x + ((s.to.x - s.from.x) * k) / 20,
            y: s.from.y + ((s.to.y - s.from.y) * k) / 20,
          };
          if (containsPoint(pt, board) || distanceToBoundary(pt, board) < re - EPS) {
            out.push(`${id}: cuts into the board at line ${s.line}`);
            break;
          }
        }
        const plunge = s.from.x === s.to.x && s.from.y === s.to.y;
        if (!plunge) continue;
        // F3/F4 plunge outside the rough stock; F5/F6 beyond the ends already cut by F3/F4.
        const b = toBoard(s.to);
        const clear =
          id === 'F3' || id === 'F4'
            ? !containsPoint(s.to, rough) && distanceToBoundary(s.to, rough) >= re - EPS
            : beyondEnds(g, b) >= re - EPS;
        if (!clear) out.push(`${id}: plunge into stock at line ${s.line}`);
      }
      // The last pass at full depth runs exactly one tool radius outside the edge.
      const last = cuts.at(-1)!;
      const mid = { x: (last.from.x + last.to.x) / 2, y: (last.from.y + last.to.y) / 2 };
      if (Math.abs(distanceToBoundary(mid, board) - re) > EPS) out.push(`${id}: final offset`);
    }
    return out;
  }

  it('cut the outline to the final size without touching the board', () => {
    expect(contourErrors(radiused())).toEqual([]);
    expect(contourErrors(flat())).toEqual([]);
  });

  it('cover each edge plus its extension, climb milling (clockwise)', () => {
    const p = radiused();
    const program = programOf(p);
    const g = geometryOf(p);
    const last = (id: string) =>
      sectionSegments(program, id)
        .filter((s) => !s.rapid)
        .at(-1)!;
    // Nut edge: +X; treble edge: towards the body (−Y); body end: −X; bass edge: +Y.
    expect(last('F4').to.x - last('F4').from.x).toBeGreaterThan(0);
    expect(last('F5').to.y - last('F5').from.y).toBeLessThan(0);
    expect(last('F3').to.x - last('F3').from.x).toBeLessThan(0);
    expect(last('F6').to.y - last('F6').from.y).toBeGreaterThan(0);
    const hwEnd = halfWidthAt(p, g.length);
    expect(last('F3').from.x).toBeCloseTo(nut.x + hwEnd + opById('F3').extension!, 3);
    expect(last('F3').to.x).toBeCloseTo(nut.x - hwEnd - opById('F3').extension!, 3);
  });

  it('satisfy the invariants for random valid boards', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        const res = computeFretboard(p);
        if (!res.ok) return;
        const cam = buildFrontsideProgram(p, res.geometry);
        if (!cam.ok) return;
        expect(contourErrors(p)).toEqual([]);
        // Only the contours go below the fixture top.
        for (const sec of cam.program.sections) {
          const bottom = sec.id >= 'F3' ? opById(sec.id).depth.bottomOffset : 0;
          expect(sec.zMin).toBeGreaterThanOrEqual(bottom - EPS);
        }
      }),
      { numRuns: 15 },
    );
  });
});
