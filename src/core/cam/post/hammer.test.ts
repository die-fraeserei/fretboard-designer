import { describe, expect, it } from 'vitest';
import { toolByNumber } from '../../../config/camStrategy';
import { computeFretboard } from '../../fretboard';
import { paramsFromPreset } from '../../presets';
import { buildBacksideProgram, buildFrontsideProgram } from '../job';
import { simulateGcode, type SimSegment } from '../sim/gcode';
import type { CamProgram } from '../toolpath';
import {
  HAMMER_ALLOWED_CODES,
  HAMMER_COMMENT_WIDTH,
  formatHammerNumber,
  hammerFiles,
  postHammer,
  sanitizeHammerComment,
  splitByTool,
  wrapComment,
} from './hammer';
import { postMasso } from './masso';

const slots: CamProgram = {
  programNumber: 1001,
  workOffset: 'G54',
  comment: 'test (program)',
  notes: ['Blank at least 150 x 534.51 x 9 mm (glue face up)'],
  sections: [
    {
      id: 'F2',
      name: 'Fret Slots',
      tool: toolByNumber(18),
      spindleRpm: 24000,
      zMin: 3.548,
      moves: [
        { type: 'rapid', z: 18.223 },
        { type: 'rapid', x: 83.174, y: 458.161 },
        { type: 'rapid', z: 8.523 },
        { type: 'feed', x: 83.174, y: 458.161, z: 7.523, feed: 1000 },
        { type: 'feed', x: 96.778, y: 458.161, z: 7.048, feed: 1000 },
        { type: 'feed', x: 53.221, y: 458.161, z: 7.048, feed: 1000 },
        { type: 'rapid', z: 18.223 },
      ],
    },
  ],
};

function programs(preset: 'steel' | 'nylon' | 'martin-d28' = 'steel') {
  const p = paramsFromPreset(preset);
  const res = computeFretboard(p);
  if (!res.ok) throw new Error('invalid preset');
  const back = buildBacksideProgram(p, res.geometry);
  const front = buildFrontsideProgram(p, res.geometry);
  if (!back.ok || !front.ok) throw new Error('CAM failed');
  return { back: back.program, front: front.program };
}

describe('formatHammerNumber', () => {
  it('formats like Fusion: trailing zeros and point trimmed, no -0', () => {
    expect(formatHammerNumber(75, 3)).toBe('75');
    expect(formatHammerNumber(116.67, 3)).toBe('116.67');
    expect(formatHammerNumber(0.5, 3)).toBe('0.5');
    expect(formatHammerNumber(-1.23456, 3)).toBe('-1.235');
    expect(formatHammerNumber(-0.0001, 3)).toBe('0');
    expect(formatHammerNumber(333.333, 1)).toBe('333.3');
    expect(formatHammerNumber(2000, 1)).toBe('2000');
  });
});

describe('comments', () => {
  it('keeps only the characters the post allows, writing out umlauts and brackets', () => {
    expect(sanitizeHammerComment("-Attention- Property 'Safe Retracts' is set")).toBe(
      '-Attention- Property Safe Retracts is set',
    );
    expect(sanitizeHammerComment('Rückseite (Ø6 × 3.5 mm); 10°')).toBe(
      'Rueckseite - D6 x 3.5 mm, 10 deg',
    );
    expect(sanitizeHammerComment('a/b + c')).toMatch(/^[a-zA-Z0-9 .,=_\-:]*$/);
  });

  it('wraps long comments instead of cutting them off', () => {
    const text = Array.from({ length: 30 }, (_, i) => `word${i}`).join(' ');
    const lines = wrapComment(text);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.length <= HAMMER_COMMENT_WIDTH)).toBe(true);
    expect(lines.join(' ')).toBe(text);
    expect(wrapComment('x'.repeat(100))).toEqual(['x'.repeat(78), 'x'.repeat(22)]);
  });
});

describe('postHammer', () => {
  const cnc = postHammer(slots, '2-2-fretboard-frontside-0-6mm-flat-end-mill');
  const lines = cnc.split('\n');

  it('writes the header like the Fusion Hammer HNC post', () => {
    expect(lines.slice(0, 11)).toEqual([
      '%',
      '(2-2-fretboard-frontside-0-6mm-flat-end-mill)',
      '(test - program)',
      '(T18 D=0.6 CR=0 - ZMIN=3.548 - flat end mill)',
      'N10 G90 G94',
      'N15 G17',
      'N20 G21',
      '(-Attention- Property Safe Retracts is set to Clearance Height.)',
      '(Ensure the clearance height will clear the part and or fixtures.)',
      '(Raise the Z-axis to a safe height before starting the program.)',
      '(Blank at least 150 x 534.51 x 9 mm - glue face up)',
    ]);
  });

  it('calls the tool, then G43 with the first Z move, then modal moves', () => {
    expect(cnc).toContain(
      [
        '',
        '(F2 Fret Slots)',
        'N25 T18 M6',
        'N30 S24000 M3',
        'N35 G17 G90 G94',
        'N40 G54',
        'N45 G0 G43 Z18.223',
        'N50 X83.174 Y458.161',
        'N55 Z8.523',
        'N60 G1 Z7.523 F1000',
        'N65 X96.778 Z7.048',
        'N70 X53.221',
        'N75 G0 Z18.223',
        'N80 M5',
        'N85 M30',
        '%',
        '',
      ].join('\n'),
    );
  });

  it('writes inch with 4 decimals and feeds with 2', () => {
    const inch = postHammer(slots, 'x', 'in');
    expect(inch).toContain('N20 G20');
    expect(inch).toContain('G1 Z0.2962 F39.37');
  });

  it('refuses several tools and sections without a Z retract first', () => {
    const twoTools = {
      ...slots,
      sections: [slots.sections[0]!, { ...slots.sections[0]!, id: 'F3', tool: toolByNumber(1) }],
    };
    expect(() => postHammer(twoTools, 'x')).toThrow(/one tool per file/);
    const noRetract = {
      ...slots,
      sections: [{ ...slots.sections[0]!, moves: slots.sections[0]!.moves.slice(1) }],
    };
    expect(() => postHammer(noRetract, 'x')).toThrow(/Z-only rapid/);
  });
});

describe('hammerFiles', () => {
  const { back, front } = programs('steel');

  it('splits each side into one file per tool, named like the reference files', () => {
    const backFiles = hammerFiles(back, 'back');
    const frontFiles = hammerFiles(front, 'front');
    expect(backFiles.map((f) => f.name)).toEqual([
      '1-1-fretboard-backside-25mm-face-mill.cnc',
      '1-2-fretboard-backside-6mm-flat-end-mill.cnc',
    ]);
    // As in samples/hammer/, without the inlay pocket (T14), which the app does not cut.
    expect(frontFiles.map((f) => f.name)).toEqual([
      '2-1-fretboard-frontside-8mm-ball-end-mill.cnc',
      '2-2-fretboard-frontside-0-6mm-flat-end-mill.cnc',
      '2-3-fretboard-frontside-6mm-flat-end-mill.cnc',
    ]);
    expect(splitByTool(front).map((p) => p.sections.map((s) => s.id))).toEqual([
      ['F1b'],
      ['F2'],
      ['F3', 'F4', 'F5', 'F6'],
    ]);
  });

  it('writes self-contained files with only the allowed codes', () => {
    for (const side of ['back', 'front'] as const) {
      for (const file of hammerFiles(side === 'back' ? back : front, side)) {
        const lines = file.text.trimEnd().split('\n');
        expect(lines[0]).toBe('%');
        expect(lines.at(-1)).toBe('%');
        expect(lines.slice(-3, -1)).toEqual([
          expect.stringMatching(/^N\d+ M5$/),
          expect.stringMatching(/^N\d+ M30$/),
        ]);
        expect(lines[1]).toBe(`(${file.name.replace(/\.cnc$/, '')})`);
        // Every non-comment line is numbered N10, N15, …
        const numbers = lines
          .filter((l) => l !== '%' && l !== '' && !l.startsWith('('))
          .map((l) => Number(/^N(\d+) /.exec(l)?.[1]));
        expect(numbers).toEqual(numbers.map((_, i) => 10 + 5 * i));
        expect(lines.every((l) => l.length <= 80)).toBe(true);
        expect(file.text.match(/G43/g)).toHaveLength(1);
        expect(file.text.match(/ M6$/gm)).toHaveLength(1);
        expect(file.text).not.toMatch(/G28|G53|G91/);
        const sim = simulateGcode(file.text);
        expect(sim.errors).toEqual([]);
        expect(sim.ended).toBe(true);
        expect(sim.codes.filter((c) => !HAMMER_ALLOWED_CODES.includes(c as never))).toEqual([]);
      }
    }
  });

  it('cuts exactly the same toolpath as the MASSO post', () => {
    const cuts = (segments: SimSegment[]) =>
      segments
        .filter((s) => !s.rapid && Number.isFinite(s.from.z))
        .map((s) => [s.to.x, s.to.y, s.to.z, s.feed, s.tool].map((v) => Math.round(v! * 1000)));
    for (const preset of ['steel', 'nylon', 'martin-d28'] as const) {
      const both = programs(preset);
      for (const side of ['back', 'front'] as const) {
        const masso = cuts(simulateGcode(postMasso(both[side])).segments);
        const hammer = hammerFiles(both[side], side).flatMap((f) =>
          cuts(simulateGcode(f.text).segments),
        );
        expect(hammer).toEqual(masso);
      }
    }
  });

  it('keeps every move of a file above the clearance height between sections', () => {
    // Without G28 retracts, each section must leave the tool at its clearance height.
    for (const file of hammerFiles(front, 'front')) {
      const segs = simulateGcode(file.text).segments;
      const firstZ = segs.find((s) => Number.isFinite(s.to.z))!.to.z;
      expect(segs.at(-1)!.to.z).toBeGreaterThanOrEqual(firstZ - 1e-3);
    }
  });
});
