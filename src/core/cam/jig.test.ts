import { describe, expect, it } from 'vitest';
import { camConfigFor, defaultJobParams } from '../jobParams';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import type { PinSettings } from '../pins';
import { paramsFromPreset } from '../presets';
import { buildJigProgram, jigOutline } from './jig';
import { hammerFiles } from './post/hammer';
import { postMasso } from './post/masso';
import { simulateGcode } from './sim/gcode';
import type { Move } from './toolpath';

function geometryOf(p: FretboardParams): FretboardGeometry {
  const r = computeFretboard(p);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.geometry;
}
const steel = paramsFromPreset('steel');
const config = (pins: Partial<PinSettings>) => camConfigFor({ ...defaultJobParams(), ...pins });
function jig(p: FretboardParams, pins: Partial<PinSettings>) {
  const r = buildJigProgram(p, geometryOf(p), { config: config(pins) });
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.program;
}
const feeds = (moves: Move[]) =>
  moves.filter((m): m is Extract<Move, { type: 'feed' }> => m.type === 'feed');

describe('glue-up drilling jig (iteration 23)', () => {
  it('has the board outline from the nut to the body end', () => {
    const g = geometryOf(steel);
    expect(jigOutline(g)).toEqual(g.outline);
    // A zero fret extends the board before the nut: the jig still starts at the nut.
    const zero = { ...steel, zeroFret: true, zeroFretNutDistance: 5 };
    const gz = geometryOf(zero);
    expect(gz.start).toBeLessThan(0);
    const outline = jigOutline(gz);
    expect(Math.min(...outline.map((p) => p.y))).toBeCloseTo(0, 9);
    expect(Math.max(...outline.map((p) => p.y))).toBeCloseTo(gz.end, 9);
  });

  it('drills the pins through, then cuts the outline with tabs, nut at X0 Y0', () => {
    const program = jig(steel, { pinMode: 'grid' });
    expect(program.sections.map((s) => [s.id, s.tool.number])).toEqual([
      ['J1', 3],
      ['J2', 1],
    ]);
    const [holes, outline] = program.sections;
    // Through 5 mm plywood and 0.3 mm into the spoilboard, at board x / −board y.
    expect(feeds(holes!.moves)).toContainEqual(
      expect.objectContaining({ x: 10, y: -17.255, z: -5.3 }),
    );
    expect(holes!.zMin).toBeCloseTo(-5.3, 9);
    const cut = feeds(outline!.moves);
    expect(Math.min(...cut.map((m) => m.z))).toBeCloseTo(-5.3, 9);
    // The tool lifts over the 1.5 mm tabs on the last level.
    expect(cut.some((m) => Math.abs(m.z - -3.5) < 1e-9)).toBe(true);
    // The contour runs outside the outline: the nut edge 3 mm (the tool radius) beyond Y0.
    expect(Math.max(...cut.map((m) => m.y))).toBeCloseTo(3, 6);
    expect(program.notes.join('\n')).toMatch(
      /JIG: 5 mm plywood, at least .* fixed on the spoilboard/,
    );
    expect(program.notes.join('\n')).toMatch(/HOLES: 4 x 3 mm/);
    // The posted program runs in the simulator without errors.
    expect(simulateGcode(postMasso(program)).errors).toEqual([]);
  });

  it('uses the fixture pins and their tool in the other modes', () => {
    const program = jig(steel, { pinMode: 'default' });
    expect(program.sections[0]!.tool.number).toBe(1);
    expect(program.notes.join('\n')).toMatch(/HOLES: 4 x 6 mm/);
    // Without pins there is nothing to drill: only the outline.
    expect(jig(steel, { pinMode: 'none' }).sections.map((s) => s.id)).toEqual(['J2']);
  });

  it('refuses pins before the nut', () => {
    const r = buildJigProgram(steel, geometryOf(steel), {
      config: config({
        pinMode: 'free',
        pinPositions: [
          { x: 0, y: 1 },
          { x: 0, y: 100 },
        ],
      }),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toEqual([{ code: 'pinOutsideJig', values: { x: 0, y: 1 } }]);
  });

  it('is file 3 of the Hammer HNC set', () => {
    const files = hammerFiles(jig(steel, { pinMode: 'grid' }), 'jig');
    expect(files.map((f) => f.name)).toEqual([
      '3-1-fretboard-drilling-jig-3mm-flat-end-mill.cnc',
      '3-2-fretboard-drilling-jig-6mm-flat-end-mill.cnc',
    ]);
  });
});
