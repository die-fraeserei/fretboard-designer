import { describe, expect, it } from 'vitest';
import { paramsFromPreset } from '../presets';
import { frets } from './frets';
import { fretMeasures } from './measures';
import { slots } from './slots';

describe('fretMeasures', () => {
  it('measures each fret of the steel preset', () => {
    const p = paramsFromPreset('steel');
    const m = fretMeasures(p, frets(p), slots(p));
    expect(m).toHaveLength(20);
    const twelfth = m[11]!;
    expect(twelfth.number).toBe(12);
    expect(twelfth.fromNut).toBeCloseTo(322.5, 9);
    expect(twelfth.width).toBeCloseTo(54, 9);
    expect(twelfth.slotLength).toBeCloseTo(54, 9);
    expect(twelfth.radius).toBeCloseTo(406.5, 9);
    // 5 + 406.5 − √(406.5² − 27²)
    expect(twelfth.crownThickness).toBeCloseTo(5.8979, 3);
    expect(m[0]!.fromPrevious).toBeCloseTo(m[0]!.fromNut, 9);
    expect(m[1]!.fromPrevious).toBeCloseTo(m[1]!.fromNut - m[0]!.fromNut, 9);
  });

  it('has no slot length on a fretless board and no radius on a flat one', () => {
    const p = paramsFromPreset('nylon', { fretless: true });
    const m = fretMeasures(p, frets(p), slots(p));
    expect(m[0]!.slotLength).toBeNull();
    expect(m[0]!.radius).toBeNull();
    expect(m[0]!.crownThickness).toBe(5);
  });

  it('reports the slot length short of the edges with blind binding', () => {
    const p = paramsFromPreset('steel', { blindBinding: true });
    const m = fretMeasures(p, frets(p), slots(p));
    expect(m[0]!.slotLength!).toBeLessThan(m[0]!.width - 3.9);
  });
});
