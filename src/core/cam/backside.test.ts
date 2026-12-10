import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAM_CONFIG, boardToMachine, indexPinsOnBoard } from '../../config/cam';
import { CAM_STRATEGY } from '../../config/camStrategy';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { planBacksideFacingFromConfig } from './facing';
import { buildBacksideProgram, frontStockTop, stockRect } from './job';
import { containsPoint, distanceToBoundary } from './polygon';
import { ALLOWED_CODES, postMasso } from './post/masso';
import { simulateGcode, type SimSegment } from './sim/gcode';

const EPS = 1e-3;
const ops = CAM_STRATEGY.setups[0]!.operations;
const [b1, b2, b3] = ops;
const T_FACE = b1!.tool;
const T_MILL = b2!.tool;
const r3 = 3; // T1 radius
const pins = CAM_CONFIG.fixture.indexPins;

function geometryOf(p: FretboardParams): FretboardGeometry {
  const res = computeFretboard(p);
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return res.geometry;
}

function backside(p: FretboardParams) {
  const g = geometryOf(p);
  const res = buildBacksideProgram(p, g);
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return { g, nc: postMasso(res.program) };
}

/** Splits the simulated segments into the three operations (B1 by tool; B2 = vertical plunges). */
function analyse(g: FretboardGeometry, nc: string) {
  const sim = simulateGcode(nc);
  const target = frontStockTop(g);
  const facing = sim.segments.filter((s) => s.tool === T_FACE);
  const mill = sim.segments.filter((s) => s.tool === T_MILL);
  const isPlunge = (s: SimSegment) => !s.rapid && s.from.x === s.to.x && s.from.y === s.to.y;
  const drill = mill.filter((s) => isPlunge(s) && s.to.z < target - EPS);
  const contour = mill.filter((s) => !s.rapid && !drill.includes(s));
  return { sim, target, facing, drill, contour };
}

function violations(g: FretboardGeometry, nc: string): string[] {
  const out: string[] = [];
  const { sim, target, facing, drill, contour } = analyse(g, nc);
  out.push(...sim.errors);
  for (const c of sim.codes) {
    if (!(ALLOWED_CODES as readonly string[]).includes(c)) out.push(`code ${c} not allowed`);
  }
  const blank = CAM_CONFIG.stock.blankThickness;
  const stock = stockRect(g);
  const insideStock = (pt: { x: number; y: number }) =>
    pt.x > stock.xMin - 12.5 &&
    pt.x < stock.xMax + 12.5 &&
    pt.y > stock.yMin - 12.5 &&
    pt.y < stock.yMax + 12.5;

  for (const s of sim.segments) {
    const at = `line ${s.line}`;
    if (!s.rapid && (!s.spindleOn || s.tool === null)) out.push(`${at}: cut without spindle/tool`);
    const xy = s.from.x !== s.to.x || s.from.y !== s.to.y;
    const top = s.tool === T_FACE ? blank : target;
    if (s.rapid && xy && Number.isFinite(s.to.x) && Math.min(s.from.z, s.to.z) < top + 5 - EPS) {
      out.push(`${at}: rapid XY move below the retract height`);
    }
    if (s.to.z < -EPS) out.push(`${at}: below the fixture top`);
  }

  // B1: levels as planned, the last one at the target; Z moves and stepovers outside the stock.
  const plan = planBacksideFacingFromConfig(g.maxCrownThickness);
  if (!plan.ok) return [...out, 'facing plan failed'];
  const levels = [...new Set(facing.filter((s) => !s.rapid).map((s) => s.to.z.toFixed(3)))];
  const expected = plan.plan.levels.map((z) => z.toFixed(3));
  if (JSON.stringify(levels) !== JSON.stringify(expected)) {
    out.push(`facing levels ${levels.join(',')} != ${expected.join(',')}`);
  }
  for (const s of facing.filter((f) => !f.rapid)) {
    if (s.from.z !== s.to.z && insideStock(s.to))
      out.push(`line ${s.line}: facing plunge over the stock`);
    if (s.from.x !== s.to.x && insideStock({ x: s.to.x, y: s.to.y })) {
      out.push(`line ${s.line}: facing stepover over the stock`);
    }
  }
  const passXs = [
    ...new Set(facing.filter((s) => !s.rapid && s.from.y !== s.to.y).map((s) => s.to.x)),
  ].sort((a, b) => a - b);
  if (passXs[0]! > stock.xMin + EPS || passXs.at(-1)! < stock.xMax - EPS)
    out.push('facing misses the stock edge');
  passXs.slice(1).forEach((x, i) => {
    if (x - passXs[i]! > (b1!.stepover ?? 0) + EPS) out.push('facing stepover too large');
  });

  // B2: one plunge per pin, at the mirrored position, to the pin hole depth.
  const holes = indexPinsOnBoard().map((pt) => boardToMachine({ ...pt, z: 0 }, 'back'));
  if (drill.length !== holes.length)
    out.push(`expected ${holes.length} holes, got ${drill.length}`);
  for (const h of holes) {
    const hit = drill.find((s) => Math.abs(s.to.x - h.x) < EPS && Math.abs(s.to.y - h.y) < EPS);
    if (!hit) out.push(`no hole at ${h.x},${h.y}`);
    else if (Math.abs(hit.to.z - (target - pins.depthInBoard)) > EPS) out.push('wrong hole depth');
  }

  // B3: never closer to the (mirrored) board than stock to leave + r; ramp limits; full last lap.
  const outline = g.outline.map((pt) => boardToMachine({ ...pt, z: 0 }, 'back'));
  const keep = b3!.stockToLeave.radial + r3;
  const ramp = b3!.entry.ramp!;
  for (const s of contour) {
    const d = distanceToBoundary(s.to, outline);
    if (containsPoint(s.to, outline) || d < keep - EPS)
      out.push(`line ${s.line}: contour gouges (${d})`);
    const len = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y);
    const drop = s.from.z - s.to.z;
    if (len > 0 && drop / len > Math.tan((ramp.angle * Math.PI) / 180) + 1e-4)
      out.push(`line ${s.line}: ramp too steep`);
    if (len === 0 && s.to.z < target - EPS)
      out.push(`line ${s.line}: contour plunges into the stock`);
  }
  const bottomLap = contour.filter((s) => s.from.z === 0 && s.to.z === 0);
  const lapLength = bottomLap.reduce(
    (sum, s) => sum + Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y),
    0,
  );
  const expectedLap = outline.reduce((sum, a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    return sum + Math.hypot(b.x - a.x, b.y - a.y);
  }, 0);
  if (lapLength < expectedLap) out.push('final contour lap is incomplete');
  return out;
}

describe('backside program', () => {
  it.each(['nylon', 'steel'] as const)('satisfies all invariants for the %s preset', (id) => {
    const p = paramsFromPreset(id);
    const { g, nc } = backside(p);
    expect(violations(g, nc)).toEqual([]);
  });

  it('runs B1 with the face mill, then B2 and B3 with one tool change', () => {
    const { nc } = backside(paramsFromPreset('steel'));
    expect(nc.match(/ M6/g)).toEqual([' M6', ' M6']);
    expect(nc).toContain('(B1 Planer)\nG28 G91 Z0.\nG90\nT22 M6\nS16000 M3\nG54\n');
    const b3Section = nc.slice(nc.indexOf('(B3 Rough Contour)'));
    expect(b3Section.slice(0, b3Section.indexOf('\nM5'))).not.toContain('M6');
  });

  it('writes the setup instructions as comments', () => {
    const { nc } = backside(paramsFromPreset('steel'));
    expect(nc).toContain('(SETUP: blank on the fixture, GLUE FACE UP playing side down)');
    expect(nc).toContain('(NEXT: flip about the centerline');
  });

  it('climb-mills the rough contour clockwise', () => {
    const { g, nc } = backside(paramsFromPreset('steel'));
    const { contour } = analyse(g, nc);
    const lap = contour.filter((s) => s.to.z === 0);
    let area = 0;
    for (const s of lap) area += s.from.x * s.to.y - s.to.x * s.from.y;
    expect(area).toBeLessThan(0);
  });

  it('reports a blank that is too thin and pins outside a narrow board', () => {
    const p = {
      ...paramsFromPreset('steel'),
      widthAtNut: 26,
      widthAt12: 30,
      edgeToBassString: 2,
      edgeToTrebleString: 2,
    };
    const thin = { ...CAM_CONFIG, stock: { ...CAM_CONFIG.stock, blankThickness: 6 } };
    const res = buildBacksideProgram(p, geometryOf(p), { config: thin });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    // all four pins lie outside the 26-30 mm wide board
    expect(res.issues.map((i) => i.code)).toEqual([
      'blankTooThin',
      ...Array<string>(4).fill('pinOutsideBoard'),
    ]);
  });

  it('reports pin holes deeper than the edge thickness', () => {
    const p = { ...paramsFromPreset('steel'), thickness: 3.5, fretSlotDepth: 2 };
    const res = buildBacksideProgram(p, geometryOf(p));
    expect(res).toMatchObject({ ok: false, issues: [{ code: 'pinHoleTooDeep' }] });
  });

  it('satisfies all invariants for random valid boards', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        const res = computeFretboard(p);
        if (!res.ok) return;
        const cam = buildBacksideProgram(p, res.geometry);
        if (!cam.ok) return;
        expect(violations(res.geometry, postMasso(cam.program))).toEqual([]);
      }),
      { numRuns: 25 },
    );
  });

  it('matches the golden file for the steel preset', async () => {
    const { nc } = backside(paramsFromPreset('steel'));
    await expect(nc).toMatchFileSnapshot('./__golden__/steel-backside.nc');
  });
});
