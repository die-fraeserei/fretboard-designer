import { describe, expect, it } from 'vitest';
import { computeFretboard } from '../fretboard';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { buildBacksideProgram } from './job';
import { buildCamPreview, formatDuration, segmentsUpToLine } from './preview';
import { postMasso } from './post/masso';

function preview(p: FretboardParams, side: 'back' | 'front') {
  const r = computeFretboard(p);
  if (!r.ok) throw new Error('invalid');
  const res = buildCamPreview(p, r.geometry, side);
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return { geometry: r.geometry, preview: res.preview };
}

describe('buildCamPreview', () => {
  it('uses the posted G-code of the setup', () => {
    const p = paramsFromPreset('steel');
    const { geometry, preview: pv } = preview(p, 'back');
    const program = buildBacksideProgram(p, geometry);
    if (!program.ok) throw new Error('invalid');
    expect(pv.gcode).toBe(postMasso(program.program, 'mm'));
    expect(pv.lines[0]).toBe('(1001)');
    expect(pv.lines.at(-1)).toBe('M30');
  });

  it('assigns every segment to its operation in program order', () => {
    const { preview: pv } = preview(paramsFromPreset('steel'), 'back');
    expect(pv.operations.map((o) => o.id)).toEqual(['B1', 'B2', 'B3']);
    const order = pv.segments.map((s) => s.op).filter((op, i, all) => op !== all[i - 1]);
    expect(order).toEqual(['B1', 'B2', 'B3']);
    for (const s of pv.segments) {
      const op = pv.operations.find((o) => o.id === s.op)!;
      expect(s.line).toBeGreaterThan(op.line);
    }
  });

  it('skips moves to machine home and keeps only finite segments', () => {
    const { preview: pv } = preview(paramsFromPreset('steel'), 'front');
    for (const s of pv.segments) {
      expect([...s.from, ...s.to].every(Number.isFinite)).toBe(true);
    }
    expect(pv.segments.length).toBeGreaterThan(1000);
  });

  it('computes stats per operation', () => {
    const { preview: pv } = preview(paramsFromPreset('steel'), 'back');
    const [b1, b2, b3] = pv.operations;
    expect(b1).toMatchObject({ toolNumber: 22, spindleRpm: 16000 });
    expect(b1!.zMin).toBeCloseTo(pv.stockTop, 3);
    // B2: 4 holes of 3.5 mm
    expect(b2!.cutLength).toBeCloseTo(4 * (5 + 3.5), 2);
    expect(b3!.zMin).toBe(0);
    for (const o of pv.operations) {
      expect(o.minutes).toBeGreaterThan(0);
      expect(o.cutLength).toBeGreaterThan(0);
    }
    expect(pv.minutes).toBeCloseTo(
      pv.operations.reduce((s, o) => s + o.minutes, 0),
      9,
    );
    expect(pv.toolChanges).toBe(2);
  });

  it('estimates cutting time from the feeds', () => {
    const { preview: pv } = preview(paramsFromPreset('steel'), 'back');
    const b2 = pv.operations[1]!;
    const plunges = pv.segments.filter((s) => s.op === 'B2' && !s.rapid);
    const cutMinutes = plunges.reduce((sum, s) => sum + Math.abs(s.to[2] - s.from[2]) / s.feed, 0);
    expect(b2.minutes).toBeGreaterThan(cutMinutes);
  });

  it('returns CAM issues instead of a preview', () => {
    const p = { ...paramsFromPreset('steel'), fretSlotWidth: 0.5 };
    const r = computeFretboard(p);
    if (!r.ok) throw new Error('invalid');
    expect(buildCamPreview(p, r.geometry, 'front')).toMatchObject({
      ok: false,
      issues: [{ code: 'toolWiderThanSlot' }],
    });
  });
});

describe('preview helpers', () => {
  it('counts segments up to a line', () => {
    const segs = [5, 6, 6, 9].map((line) => ({
      from: [0, 0, 0] as [number, number, number],
      to: [0, 0, 0] as [number, number, number],
      rapid: true,
      feed: 0,
      line,
      op: 'X1',
    }));
    expect(segmentsUpToLine(segs, 4)).toBe(0);
    expect(segmentsUpToLine(segs, 6)).toBe(3);
    expect(segmentsUpToLine(segs, 100)).toBe(4);
  });

  it('formats durations', () => {
    expect(formatDuration(0.5)).toBe('0:30');
    expect(formatDuration(12.25)).toBe('12:15');
    expect(formatDuration(75)).toBe('1:15:00');
  });
});
