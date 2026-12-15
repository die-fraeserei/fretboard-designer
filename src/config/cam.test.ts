import { describe, expect, it } from 'vitest';
import raw from './cam.json';
import {
  buildCamConfig,
  CAM_CONFIG,
  boardToMachine,
  camFileSchema,
  FIXTURES,
  indexPinsOnBoard,
  MATERIALS,
} from './cam';

describe('CAM config', () => {
  it('parses against the schema', () => {
    expect(camFileSchema.safeParse(raw).success).toBe(true);
  });

  it('places the nut centre at the measured WCS position', () => {
    expect(boardToMachine({ x: 0, y: 0, z: 0 }, 'front')).toEqual({ x: 75, y: 494.51, z: 0 });
  });

  it('maps the body end of the Fusion reference board (454.513 mm from the nut)', () => {
    const p = boardToMachine({ x: 0, y: 454.513, z: 0 }, 'front');
    expect(p.y).toBeCloseTo(39.997, 3);
  });

  it('puts the treble side at +X on the front and at -X on the back', () => {
    expect(boardToMachine({ x: 10, y: 0, z: 0 }, 'front').x).toBe(85);
    expect(boardToMachine({ x: 10, y: 0, z: 0 }, 'back').x).toBe(65);
  });

  it('measures back-side Z down from the stock top', () => {
    expect(boardToMachine({ x: 0, y: 0, z: 0 }, 'back', 7.223).z).toBeCloseTo(7.223, 6);
  });

  it('has index pins symmetric about the centerline, so they register after the flip', () => {
    const pins = indexPinsOnBoard();
    for (const pin of pins) {
      const mirrored = boardToMachine({ x: pin.x, y: pin.y, z: 0 }, 'back');
      const hit = CAM_CONFIG.fixture.indexPins.positions.some(
        (q) => Math.abs(q.x - mirrored.x) < 1e-6 && Math.abs(q.y - mirrored.y) < 1e-6,
      );
      expect(hit).toBe(true);
    }
  });

  it('reports the index pins relative to the nut', () => {
    const pins = indexPinsOnBoard();
    expect(pins[0]?.x).toBeCloseTo(-13, 6);
    expect(pins[0]?.y).toBeCloseTo(13.65, 6);
    expect(pins[3]?.x).toBeCloseTo(15.859, 6);
    expect(pins[3]?.y).toBeCloseTo(356.518, 6);
  });
});

describe('CAM config validation', () => {
  it('rejects a finishing stepdown larger than the maximum stepdown', () => {
    const bad = {
      ...raw,
      materials: [{ id: 'ebony', facingMaxStepdown: 0.5, facingFinishingStepdown: 1 }],
    };
    expect(camFileSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a max cutting feed above the rapid rate', () => {
    const machine = { rapidFeedrate: 3000, maxCuttingFeedrate: 4000 };
    expect(camFileSchema.safeParse({ ...raw, machine }).success).toBe(false);
  });

  it('rejects duplicate ids and defaults that reference unknown entries', () => {
    expect(
      camFileSchema.safeParse({ ...raw, fixtures: [raw.fixtures[0], raw.fixtures[0]] }).success,
    ).toBe(false);
    expect(
      camFileSchema.safeParse({ ...raw, jobDefaults: { ...raw.jobDefaults, material: 'oak' } })
        .success,
    ).toBe(false);
  });
});

describe('fixtures, materials and job defaults', () => {
  it('offers the guitar fixture and ebony, rosewood and maple', () => {
    expect(FIXTURES.map((f) => f.id)).toEqual(['guitar']);
    expect(MATERIALS.map((m) => [m.id, m.facingMaxStepdown, m.facingFinishingStepdown])).toEqual([
      ['ebony', 1, 0.5],
      ['rosewood', 1, 0.5],
      ['maple', 1.5, 0.5],
    ]);
  });

  it('builds the default configuration from the job defaults', () => {
    expect(CAM_CONFIG.fixture.name).toBe('Fretboard_Fixture v1');
    expect(CAM_CONFIG.stock).toEqual({ blankThickness: 9, sideOffset: 10, backsideAllowance: 1 });
    expect(CAM_CONFIG.material).toEqual({
      name: 'ebony',
      facingMaxStepdown: 1,
      facingFinishingStepdown: 0.5,
    });
  });

  it('takes stepdowns from the material unless given, and falls back for unknown ids', () => {
    const c = buildCamConfig({
      fixture: 'nope',
      material: 'maple',
      blankThickness: 8,
      backsideAllowance: 0.5,
    });
    expect(c.fixture.id).toBe('guitar');
    expect(c.material).toEqual({
      name: 'maple',
      facingMaxStepdown: 1.5,
      facingFinishingStepdown: 0.5,
    });
    expect(c.stock.blankThickness).toBe(8);
    expect(
      buildCamConfig({ ...c.stock, fixture: 'guitar', material: 'maple', facingMaxStepdown: 2 })
        .material.facingMaxStepdown,
    ).toBe(2);
  });
});
