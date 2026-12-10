import { describe, expect, it } from 'vitest';
import { toolByNumber } from '../../../config/camStrategy';
import { simulateGcode } from '../sim/gcode';
import type { CamProgram } from '../toolpath';
import { ALLOWED_CODES, formatNumber, postMasso } from './masso';

const program: CamProgram = {
  programNumber: 1001,
  workOffset: 'G54',
  comment: 'test (program)',
  notes: [],
  sections: [
    {
      id: 'F2',
      name: 'Fret Slots',
      tool: toolByNumber(18),
      spindleRpm: 24000,
      zMin: 2.5,
      moves: [
        { type: 'rapid', z: 20 },
        { type: 'rapid', x: 50, y: 100 },
        { type: 'rapid', z: 6 },
        { type: 'feed', x: 50, y: 100, z: 5, feed: 333 },
        { type: 'feed', x: 60, y: 100, z: 4.8, feed: 1000 },
        { type: 'feed', x: 70, y: 100, z: 4.8, feed: 1000 },
        { type: 'comment', text: 'next' },
        { type: 'rapid', z: 20 },
      ],
    },
  ],
};

describe('formatNumber', () => {
  it('trims trailing zeros and keeps the decimal point', () => {
    expect(formatNumber(75, 3)).toBe('75.');
    expect(formatNumber(0.5, 3)).toBe('0.5');
    expect(formatNumber(-1.23456, 3)).toBe('-1.235');
    expect(formatNumber(-0.0001, 3)).toBe('0.');
    expect(formatNumber(1000, 0)).toBe('1000.');
  });
});

describe('postMasso', () => {
  const nc = postMasso(program);

  it('writes the program header like the Fusion MASSO post', () => {
    expect(nc.split('\n').slice(0, 5)).toEqual([
      '(1001)',
      '(test program)',
      '(T18 D=0.6 CR=0 - ZMIN=2.5 - flat end mill)',
      'G90 G94 G17',
      'G21',
    ]);
  });

  it('starts each section with a safe retract, tool change, spindle and work offset', () => {
    expect(nc).toContain(
      '(F2 Fret Slots)\nG28 G91 Z0.\nG90\nT18 M6\nS24000 M3\nG54\nG0 Z20.\nX50. Y100.\n',
    );
  });

  it('suppresses unchanged words and repeats feeds only when they change', () => {
    expect(nc).toContain('G1 Z5. F333.\nX60. Z4.8 F1000.\nX70.\n(next)\nG0 Z20.\n');
  });

  it('ends with spindle stop, Z and XY home, and M30', () => {
    expect(nc.endsWith('M5\nG28 G91 Z0.\nG90\nG28 G91 X0. Y0.\nG90\nM30\n')).toBe(true);
  });

  it('converts to inches with G20', () => {
    const inch = postMasso(program, 'in');
    expect(inch).toContain('\nG20\n');
    expect(inch).toContain('X1.9685 Y3.937');
    expect(inch).toContain('F13.1');
    const sim = simulateGcode(inch);
    expect(sim.errors).toEqual([]);
    expect(sim.segments.at(-4)?.to.x).toBeCloseTo(70, 3);
  });

  it('only emits whitelisted codes and parses cleanly', () => {
    const sim = simulateGcode(nc);
    expect(sim.errors).toEqual([]);
    for (const c of sim.codes) expect(ALLOWED_CODES).toContain(c);
  });
});
