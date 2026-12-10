import { describe, expect, it } from 'vitest';
import { simulateGcode } from './gcode';

describe('simulateGcode', () => {
  it('tracks modal motion, feed, tool and spindle', () => {
    const sim = simulateGcode('T3 M6\nS1000 M3\nG90\nG0 X1 Y2\nZ3\nG1 Z-1 F100\nX5\nM5\nM30\n');
    expect(sim.errors).toEqual([]);
    const [, , cut, side] = sim.segments;
    expect(cut).toMatchObject({ rapid: false, feed: 100, tool: 3, spindleOn: true, rpm: 1000 });
    expect(cut?.to).toEqual({ x: 1, y: 2, z: -1 });
    expect(side?.to).toEqual({ x: 5, y: 2, z: -1 });
    expect(sim.codes).toEqual(['M6', 'M3', 'G90', 'G0', 'G1', 'M5', 'M30']);
  });

  it('moves G28 G91 axes to machine home', () => {
    const sim = simulateGcode('G90\nG0 X1 Y1 Z1\nG28 G91 Z0\nG90\nM30\n');
    expect(sim.segments.at(-1)?.to).toEqual({ x: 1, y: 1, z: Infinity });
  });

  it('converts inch input to mm', () => {
    const sim = simulateGcode('G20\nG90\nG0 X1\nG1 Y1 F10\nM30\n');
    expect(sim.segments[1]?.to.y).toBeCloseTo(25.4);
    expect(sim.segments[1]?.feed).toBeCloseTo(254);
  });

  it('reports malformed or unsupported input', () => {
    const sim = simulateGcode('G1 X1\nX\nG91\nG0 X1\n');
    expect(sim.errors).toEqual([
      'line 1: G1 without feed',
      'line 2: malformed word X',
      'line 4: incremental motion is not used by this post',
      'program does not end with M30',
    ]);
  });

  it('ignores comments', () => {
    expect(simulateGcode('(G1 X1 garbage)\nM30\n').errors).toEqual([]);
  });
});
