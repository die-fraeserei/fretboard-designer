import { describe, expect, it } from 'vitest';
import { boardToMachine } from '../../config/cam';
import { camConfigFor, defaultJobParams } from '../jobParams';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import type { PinSettings } from '../pins';
import { paramsFromPreset } from '../presets';
import { buildBacksideProgram, buildFrontsideProgram } from './job';
import { postMasso } from './post/masso';
import { simulateGcode } from './sim/gcode';

function geometryOf(p: FretboardParams): FretboardGeometry {
  const res = computeFretboard(p);
  if (!res.ok) throw new Error(JSON.stringify(res.issues));
  return res.geometry;
}
const nylon = paramsFromPreset('nylon');
const steel = paramsFromPreset('steel');
const config = (pins: Partial<PinSettings>) => camConfigFor({ ...defaultJobParams(), ...pins });

function programs(p: FretboardParams, pins: Partial<PinSettings>) {
  const g = geometryOf(p);
  const back = buildBacksideProgram(p, g, { config: config(pins) });
  const front = buildFrontsideProgram(p, g, { config: config(pins) });
  if (!back.ok || !front.ok) throw new Error('CAM failed');
  return { g, back: back.program, front: front.program };
}

describe('index pin modes in the CAM programs (iteration 19)', () => {
  it('faces the backside only when there are no pins', () => {
    const { back, front } = programs(nylon, { pinMode: 'none' });
    expect(back.sections.map((s) => s.id)).toEqual(['B1']);
    expect(back.notes.join('\n')).toMatch(/NO INDEX PINS: glue face faced only/);
    // The frontside still cuts everything; its notes say how to place the board.
    expect(front.sections.map((s) => s.id)).toEqual(
      programs(nylon, { pinMode: 'default' }).front.sections.map((s) => s.id),
    );
    expect(front.notes.join('\n')).toMatch(/NOT registered by index pins/);
  });

  it('drills the free pins at their positions and depth', () => {
    const pinPositions = [
      { x: 5, y: 40 },
      { x: -8, y: 300 },
      { x: 0, y: 420 },
    ];
    const { back, front } = programs(nylon, { pinMode: 'free', pinPositions, pinDepth: 2.5 });
    expect(back.sections.map((s) => s.id)).toEqual(['B1', 'B2', 'B3']);
    const sim = simulateGcode(postMasso(back));
    const b2 = back.sections.find((s) => s.id === 'B2')!;
    const plunges = sim.segments.filter(
      (s) =>
        s.tool === b2.tool.number &&
        !s.rapid &&
        s.from.x === s.to.x &&
        s.from.y === s.to.y &&
        s.to.z < s.from.z,
    );
    const cfg = config({ pinMode: 'free', pinPositions });
    for (const pin of pinPositions) {
      const m = boardToMachine({ ...pin, z: 0 }, 'back', 0, cfg);
      expect(
        plunges.some((s) => Math.abs(s.to.x - m.x) < 1e-3 && Math.abs(s.to.y - m.y) < 1e-3),
      ).toBe(true);
    }
    const deflt = programs(nylon, { pinMode: 'default' }).back.sections.find((s) => s.id === 'B2')!;
    expect(b2.zMin - deflt.zMin).toBeCloseTo(3.5 - 2.5, 6);
    // Own pins: the frontside lists the holes the fixture needs.
    expect(front.notes.join('\n')).toMatch(/CUSTOM INDEX PINS: the fixture needs 6 mm holes at/);
  });

  it('warns about a pin under a fret slot in the frontside notes', () => {
    const { front } = programs(steel, { pinMode: 'default' });
    const warnings = front.notes.filter((n) => n.startsWith('WARNING'));
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/fret slot 14 cuts .* into the hole of index pin 3/);
  });

  it('drills the grid pins with the grid tool and names their fixture holes (iteration 23)', () => {
    const { back, front } = programs(steel, { pinMode: 'grid' });
    const b2 = back.sections.find((s) => s.id === 'B2')!;
    expect(b2.tool.number).toBe(3);
    expect(b2.spindleRpm).toBe(16000);
    const plunges = b2.moves.filter((m) => m.type === 'feed');
    // Mirrored on the backside: board x 10 lies at X 65.
    expect(plunges).toContainEqual(expect.objectContaining({ x: 65, y: 477.255 }));
    expect(front.notes.join('\n')).toMatch(
      /GRID INDEX PINS: 3 mm pins in the fixture's grid holes at X65 Y477.255, X85 Y477.255/,
    );
  });

  it('refuses a drilling tool wider than the pins', () => {
    const g = geometryOf(steel);
    const cfg = config({ pinMode: 'default' });
    const narrow = {
      ...cfg,
      fixture: { ...cfg.fixture, indexPins: { ...cfg.fixture.indexPins, diameter: 4 } },
    };
    const r = buildBacksideProgram(steel, g, { config: narrow });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues).toContainEqual({
        code: 'toolWiderThanPin',
        values: { tool: 6, pin: 4, number: 1 },
      });
  });
});
