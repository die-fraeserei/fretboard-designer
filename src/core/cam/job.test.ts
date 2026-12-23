import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAM_CONFIG } from '../../config/cam';
import { CAM_STRATEGY, toolByNumber } from '../../config/camStrategy';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import { halfWidthAt } from '../geometry/outline';
import { slotY, type Slot } from '../geometry/slots';
import { surfaceZ } from '../geometry/surface';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { buildFrontsideProgram, frontStockTop } from './job';
import { RUN_OUT } from './ops/fretSlots';
import { ALLOWED_CODES, postMasso } from './post/masso';
import { simulateGcode, type SimSegment } from './sim/gcode';
import type { CamProgram } from './toolpath';

const EPS = 1e-3;
const op = CAM_STRATEGY.setups[1]!.operations.find((o) => o.id === 'F2')!;
const tool = toolByNumber(op.tool);
const r = tool.diameter / 2;
const { nut } = CAM_CONFIG.fixture;
const maxRampSlope = Math.tan((op.entry.ramp!.angle * Math.PI) / 180);

function geometryOf(p: FretboardParams): FretboardGeometry {
  const res = computeFretboard(p);
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return res.geometry;
}

/** The frontside program reduced to its fret slot section F2, posted. */
function slotGcode(program: CamProgram): string {
  return postMasso({ ...program, sections: program.sections.filter((s) => s.id === 'F2') });
}

function gcodeFor(p: FretboardParams) {
  const g = geometryOf(p);
  const res = buildFrontsideProgram(p, g);
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return { g, nc: slotGcode(res.program), full: postMasso(res.program) };
}

/** Board coordinates of a machine point (front side). */
const toBoard = (pt: { x: number; y: number }) => ({ x: pt.x - nut.x, y: nut.y - pt.y });

function localSurface(p: FretboardParams, x: number, y: number) {
  const hw = halfWidthAt(p, y);
  return surfaceZ(p, Math.max(-hw, Math.min(hw, x)), y);
}

/**
 * Whether board point (x, y) lies on the tool centre band of the slot: within (width − tool) / 2 of
 * its centre line, measured across the slot (slanted on fanned boards, iteration 22).
 */
function inSlotBand(slot: Slot, x: number, y: number): boolean {
  const k = Math.hypot(1, slot.slope);
  return Math.abs(y - slotY(slot, x)) <= ((slot.width - tool.diameter) / 2) * k + EPS;
}

/** Checks all invariants of §8.8 for a fret slot program; returns a list of violations. */
function violations(p: FretboardParams, g: FretboardGeometry, nc: string): string[] {
  const out: string[] = [];
  const sim = simulateGcode(nc);
  out.push(...sim.errors);
  for (const c of sim.codes) {
    if (!(ALLOWED_CODES as readonly string[]).includes(c)) out.push(`code ${c} not allowed`);
  }
  const retractZ = frontStockTop(g) + (op.heights?.retractAboveStock ?? 0);
  const feedAbove = op.heights?.feedHeightAboveTop ?? 0;
  const cuts = sim.segments.filter((s) => !s.rapid);

  for (const s of sim.segments) {
    const at = `line ${s.line}`;
    const xyMoves = s.from.x !== s.to.x || s.from.y !== s.to.y;
    if (s.rapid) {
      if (xyMoves && (s.from.z < retractZ - EPS || s.to.z < retractZ - EPS)) {
        out.push(`${at}: rapid XY move below the retract height`);
      }
      if (!xyMoves && Number.isFinite(s.to.x)) {
        const b = toBoard(s.to);
        if (s.to.z < localSurface(p, b.x, b.y) + feedAbove - EPS) out.push(`${at}: rapid too low`);
      }
      continue;
    }
    if (!s.spindleOn || s.tool !== tool.number) out.push(`${at}: cut without spindle/tool`);
    const a = toBoard(s.from);
    const b = toBoard(s.to);
    const slot = g.slots.find((sl) => inSlotBand(sl, b.x, b.y));
    if (!slot) {
      out.push(`${at}: cut outside every slot (y = ${b.y})`);
      continue;
    }
    // The passes reach r + RUN_OUT past through ends (stop r short of blind ends), along the slot.
    const reach = (slot.blind ? -r : r + RUN_OUT) / Math.hypot(1, slot.slope);
    if (b.x < slot.xMin - reach - EPS || b.x > slot.xMax + reach + EPS)
      out.push(`${at}: slot runs past its end (x = ${b.x})`);
    const depthTo = localSurface(p, b.x, b.y) - s.to.z;
    if (depthTo > slot.depth + EPS)
      out.push(`${at}: below the slot bottom by ${depthTo - slot.depth}`);
    if (s.to.z < -EPS) out.push(`${at}: below the fixture top`);
    const xy = Math.hypot(b.x - a.x, b.y - a.y);
    const depthFrom = localSurface(p, a.x, a.y) - s.from.z;
    if (xy < 1e-9) {
      if (depthTo > EPS) out.push(`${at}: plunge into material`);
      // G-code coordinates are rounded to 0.001 mm: both Z values, plus the surface height at the
      // rounded X on steep radii, may shift the depth difference by up to ~0.0015 mm.
    } else if ((depthTo - depthFrom - 0.0015) / xy > maxRampSlope) {
      out.push(`${at}: ramp steeper than ${op.entry.ramp!.angle}°`);
    }
  }

  // Coverage: along every slot, the final depth is reached everywhere.
  for (const slot of g.slots) {
    const along = cuts.filter((s: SimSegment) => {
      const a = toBoard(s.from);
      const b = toBoard(s.to);
      return inSlotBand(slot, a.x, a.y) && inSlotBand(slot, b.x, b.y);
    });
    const inset = slot.blind ? r / Math.hypot(1, slot.slope) : 0;
    const x0 = slot.xMin + inset;
    const x1 = slot.xMax - inset;
    for (let i = 0; i <= 50; i++) {
      const x = x0 + ((x1 - x0) * i) / 50;
      let zMin = Infinity;
      for (const s of along) {
        const xa = toBoard(s.from).x;
        const xb = toBoard(s.to).x;
        if (x < Math.min(xa, xb) - EPS || x > Math.max(xa, xb) + EPS) continue;
        const t = xb === xa ? 0 : (x - xa) / (xb - xa);
        zMin = Math.min(zMin, s.from.z + t * (s.to.z - s.from.z));
      }
      const bottom = localSurface(p, x, slotY(slot, x)) - slot.depth;
      if (zMin > bottom + 0.011) {
        out.push(
          `fret ${slot.fret}: not cut to depth at x = ${x.toFixed(2)} (${zMin} > ${bottom})`,
        );
        break;
      }
    }
  }
  return out;
}

describe('frontside program: fret slots (F2)', () => {
  it.each(['nylon', 'steel'] as const)('satisfies all invariants for the %s preset', (id) => {
    const p = paramsFromPreset(id);
    const { g, nc } = gcodeFor(p);
    expect(violations(p, g, nc)).toEqual([]);
  });

  it('keeps blind slots inside the binding', () => {
    const p = { ...paramsFromPreset('steel'), blindBinding: true, bindingWidth: 1.6 };
    const { g, nc } = gcodeFor(p);
    expect(violations(p, g, nc)).toEqual([]);
  });

  it('cuts fret lines on a fretless board', () => {
    const p = { ...paramsFromPreset('nylon'), fretless: true, fretLines: true };
    const { g, nc } = gcodeFor(p);
    expect(violations(p, g, nc)).toEqual([]);
    expect(nc).toContain('(Line 1)');
  });

  it('makes several lateral passes when the slot is wider than the tool', () => {
    const p = { ...paramsFromPreset('steel'), fretSlotWidth: 1 };
    const { g, nc } = gcodeFor(p);
    expect(violations(p, g, nc)).toEqual([]);
    const ys = new Set(
      simulateGcode(nc)
        .segments.filter((s) => !s.rapid)
        .map((s) => s.to.y.toFixed(3)),
    );
    // 1 mm slot, 0.6 mm tool, lateral stepover ≤ half the tool diameter → 3 passes
    expect(ys.size).toBe(g.slots.length * 3);
  });

  it('follows the radius: constant depth below the surface', () => {
    const p = paramsFromPreset('steel');
    const { g, nc } = gcodeFor(p);
    const slot = g.slots[0]!;
    const bottom = simulateGcode(nc)
      .segments.filter((s) => !s.rapid && Math.abs(toBoard(s.to).y - slot.y) < EPS)
      .map((s) => ({ x: toBoard(s.to).x, z: s.to.z }))
      .filter((pt) => Math.abs(localSurface(p, pt.x, slot.y) - pt.z - slot.depth) < EPS);
    const zs = bottom.map((pt) => pt.z);
    // centre is higher than the ends because the bottom follows the crown
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(0.3);
  });

  it('reports CAM issues instead of generating unsafe code', () => {
    const narrow = { ...paramsFromPreset('steel'), fretSlotWidth: 0.5 };
    expect(buildFrontsideProgram(narrow, geometryOf(narrow))).toMatchObject({
      ok: false,
      issues: [{ code: 'toolWiderThanSlot' }],
    });
    const long = { ...paramsFromPreset('steel'), scaleLength: 900 };
    expect(buildFrontsideProgram(long, geometryOf(long))).toMatchObject({
      ok: false,
      issues: [{ code: 'boardExceedsFixture' }],
    });
  });

  it('skips the fret slots on a fretless board without fret lines', () => {
    const fretless = { ...paramsFromPreset('steel'), fretless: true, fretLines: false };
    const res = buildFrontsideProgram(fretless, geometryOf(fretless));
    if (!res.ok) throw new Error(JSON.stringify(res.issues));
    expect(res.program.sections.map((s) => s.id)).toEqual(['F1b', 'F3', 'F4', 'F5', 'F6']);
  });

  it('satisfies all invariants for random valid boards', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        const res = computeFretboard(p);
        if (!res.ok) return;
        const cam = buildFrontsideProgram(p, res.geometry);
        if (!cam.ok) return;
        expect(violations(p, res.geometry, slotGcode(cam.program))).toEqual([]);
      }),
      { numRuns: 25 },
    );
  });

  it('cuts slightly fanned slots inside their slanted band (regression)', () => {
    // A counterexample of the property above: a 0.03 mm fan, straight nut (iteration 22).
    const p: FretboardParams = {
      ...paramsFromPreset('steel'),
      scaleLength: 300,
      fretCount: 1,
      widthAtNut: 30,
      widthAt12: 30,
      edgeToBassString: 0,
      edgeToTrebleString: 0,
      radiusAtNut: null,
      radiusAt12: null,
      thickness: 3.5,
      fretSlotWidth: 0.599999999,
      fretSlotDepth: 0.35,
      extraLength: 1,
      stringCount: 4,
      stringGauges: [1.143, 1.651, 2.032, 2.667],
      multiscale: true,
      scaleBass: 300.03063305818966,
      scaleTreble: 300,
      perpendicularFret: 0,
    };
    const res = computeFretboard(p);
    if (!res.ok) throw new Error('invalid');
    const cam = buildFrontsideProgram(p, res.geometry);
    if (!cam.ok) throw new Error('no program');
    expect(violations(p, res.geometry, slotGcode(cam.program))).toEqual([]);
  });

  it('matches the golden file for the steel preset', async () => {
    const { full } = gcodeFor(paramsFromPreset('steel'));
    await expect(full).toMatchFileSnapshot('./__golden__/steel-frontside.nc');
  });
});
