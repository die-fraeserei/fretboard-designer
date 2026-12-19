import { describe, expect, it } from 'vitest';
import { computeFretboard } from '../fretboard';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { buildBacksideProgram } from './job';
import { CAM_CONFIG } from '../../config/cam';
import {
  buildCamPreview,
  formatDuration,
  playbackAt,
  segmentsOfOperations,
  segmentsUpToLine,
  timeAfterSegments,
  type PreviewSegment,
} from './preview';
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

  it('times every segment at its feed (rapids at the rapid rate) and accumulates the time', () => {
    const { preview: pv } = preview(paramsFromPreset('steel'), 'front');
    let end = 0;
    for (const s of pv.segments) {
      const len = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]);
      const rate = s.rapid ? CAM_CONFIG.machine.rapidFeedrate : s.feed;
      expect(s.seconds).toBeCloseTo((len / rate) * 60, 9);
      end += s.seconds;
      expect(s.end).toBeCloseTo(end, 6);
    }
    expect(pv.minutes * 60).toBeCloseTo(end, 6);
  });

  it('caps the cutting feeds at the machine maximum and notes it in the program', () => {
    const p = paramsFromPreset('steel');
    const r = computeFretboard(p);
    if (!r.ok) throw new Error('invalid');
    const config = { ...CAM_CONFIG, machine: { ...CAM_CONFIG.machine, maxCuttingFeedrate: 900 } };
    const res = buildCamPreview(p, r.geometry, 'back', { config });
    if (!res.ok) throw new Error('no preview');
    const feeds = res.preview.segments.filter((s) => !s.rapid).map((s) => s.feed);
    expect(Math.max(...feeds)).toBe(900);
    expect(res.preview.lines).toContain(
      '(Feeds of B1, B2, B3 capped at the machine maximum of 900 mm/min)',
    );
    // With the configured maximum nothing is capped.
    expect(preview(p, 'back').preview.gcode).not.toContain('capped');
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
      seconds: 0,
      end: 0,
    }));
    expect(segmentsUpToLine(segs, 4)).toBe(0);
    expect(segmentsUpToLine(segs, 6)).toBe(3);
    expect(segmentsUpToLine(segs, 100)).toBe(4);
  });

  it('finds the tool position at a time and the time after a number of segments', () => {
    const seg = (x0: number, x1: number, end: number): PreviewSegment => ({
      from: [x0, 0, 0],
      to: [x1, 0, 0],
      rapid: false,
      feed: 600,
      line: 1,
      op: 'X1',
      seconds: x1 - x0,
      end,
    });
    const segs = [seg(0, 10, 10), seg(10, 30, 30)];
    expect(playbackAt(segs, 0)).toEqual({ done: 0, active: -1, position: null });
    expect(playbackAt(segs, 5)).toEqual({ done: 0, active: 0, position: [5, 0, 0] });
    expect(playbackAt(segs, 10)).toEqual({ done: 1, active: 0, position: [10, 0, 0] });
    expect(playbackAt(segs, 25)).toEqual({ done: 1, active: 1, position: [25, 0, 0] });
    expect(playbackAt(segs, 99)).toEqual({ done: 2, active: 1, position: [30, 0, 0] });
    expect(timeAfterSegments(segs, 0)).toBe(0);
    expect(timeAfterSegments(segs, 1)).toBe(10);
    expect(timeAfterSegments(segs, 5)).toBe(30);
  });

  it('keeps the segments of the selected operations and recounts the time', () => {
    const seg = (op: string, seconds: number, end: number): PreviewSegment => ({
      from: [0, 0, 0],
      to: [1, 0, 0],
      rapid: false,
      feed: 600,
      line: 1,
      op,
      seconds,
      end,
    });
    const segs = [seg('B1', 5, 5), seg('B2', 7, 12), seg('B3', 3, 15), seg('B3', 2, 17)];
    const kept = segmentsOfOperations(segs, ['B1', 'B3']);
    expect(kept.map((s) => [s.op, s.end])).toEqual([
      ['B1', 5],
      ['B3', 8],
      ['B3', 10],
    ]);
    expect(segs[2]!.end).toBe(15);
    expect(segmentsOfOperations(segs, [])).toEqual([]);
  });

  it('formats durations', () => {
    expect(formatDuration(0.5)).toBe('0:30');
    expect(formatDuration(12.25)).toBe('12:15');
    expect(formatDuration(75)).toBe('1:15:00');
  });
});
