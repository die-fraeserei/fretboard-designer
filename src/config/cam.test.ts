import { describe, expect, it } from 'vitest';
import raw from './cam.json';
import { CAM_CONFIG, boardToMachine, camConfigSchema, indexPinsOnBoard } from './cam';

describe('CAM config', () => {
  it('parses against the schema', () => {
    expect(camConfigSchema.safeParse(raw).success).toBe(true);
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
      material: { ...raw.material, facingMaxStepdown: 0.5, facingFinishingStepdown: 1 },
    };
    expect(camConfigSchema.safeParse(bad).success).toBe(false);
  });
});
