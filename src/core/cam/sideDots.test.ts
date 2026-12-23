import { describe, expect, it } from 'vitest';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { placedSideDots, standardSideDots } from '../sideDots';
import { hammerFiles } from './post/hammer';
import { postMasso } from './post/masso';
import { simulateGcode } from './sim/gcode';
import { buildSideDotProgram } from './sideDots';
import type { Move } from './toolpath';

function geometryOf(p: FretboardParams): FretboardGeometry {
  const r = computeFretboard(p);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.geometry;
}
const steel = paramsFromPreset('steel');
const dotted: FretboardParams = { ...steel, sideDots: true, sideDotFrets: standardSideDots(steel) };
const feeds = (moves: Move[]) =>
  moves.filter((m): m is Extract<Move, { type: 'feed' }> => m.type === 'feed');

function program(p: FretboardParams) {
  const r = buildSideDotProgram(p, geometryOf(p));
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.program;
}

describe('side-dot program (iteration 24)', () => {
  it('drills the dots into the bass edge with T4: X across the edge, Y along it', () => {
    const prog = program(dotted);
    expect(prog.sections.map((s) => [s.id, s.tool.number, s.spindleRpm])).toEqual([
      ['S1', 4, 24000],
    ]);
    const cut = feeds(prog.sections[0]!.moves);
    // 2 mm dots with the 1 mm tool: bored helically around the centre, X = 5 − 2.5 from the top face.
    const first = placedSideDots(dotted)[0]!;
    expect(cut).toContainEqual(expect.objectContaining({ x: 2.5, y: -first.s, z: -2.5 }));
    const around = cut.filter((m) => Math.abs(Math.hypot(m.x - 2.5, m.y + first.s) - 0.5) < 1e-9);
    expect(around.length).toBeGreaterThan(12);
    expect(prog.sections[0]!.zMin).toBeCloseTo(-2.5, 9);
    expect(prog.notes.join('\n')).toMatch(/BASS EDGE UP/);
    expect(prog.notes.join('\n')).toMatch(/DOTS: 9 side dots \(2 mm, 2.5 mm deep\)/);
    expect(simulateGcode(postMasso(prog)).errors).toEqual([]);
  });

  it('plunges straight down for dots as wide as the tool', () => {
    const p: FretboardParams = {
      ...dotted,
      sideDotFrets: [
        {
          ...dotted.sideDotFrets[0]!,
          dots: [{ diameter: 1, position: 'front', distance: 1.5, depth: 1.5 }],
        },
      ],
    };
    const cut = feeds(program(p).sections[0]!.moves);
    expect(cut).toEqual([expect.objectContaining({ x: 1.5, z: -1.5, feed: 200 })]);
  });

  it('needs valid side dots', () => {
    const none = buildSideDotProgram(steel, geometryOf(steel));
    expect(none).toEqual({ ok: false, issues: [{ code: 'noSideDots' }] });
    const tooBig: FretboardParams = {
      ...dotted,
      sideDotFrets: [
        {
          ...dotted.sideDotFrets[0]!,
          dots: [{ ...dotted.sideDotFrets[0]!.dots[0]!, diameter: 6 }],
        },
      ],
    };
    expect(buildSideDotProgram(tooBig, geometryOf(tooBig))).toEqual({
      ok: false,
      issues: [{ code: 'invalidSideDots' }],
    });
  });

  it('is file 4 of the Hammer HNC set', () => {
    expect(hammerFiles(program(dotted), 'side').map((f) => f.name)).toEqual([
      '4-1-fretboard-side-dots-1mm-flat-end-mill.cnc',
    ]);
  });
});
