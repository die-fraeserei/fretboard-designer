import { paramsFromPreset } from '../presets';
import { boardLength } from './outline';
import { outerStrings } from './strings';

describe('outerStrings', () => {
  it('keeps the configured edge distances along the whole board', () => {
    const p = paramsFromPreset('steel', { edgeToBassString: 4, edgeToTrebleString: 3 });
    const s = outerStrings(p);
    const yEnd = boardLength(p);
    expect(s.bass.a).toEqual({ x: -22 + 4, y: 0 });
    expect(s.treble.a).toEqual({ x: 22 - 3, y: 0 });
    expect(s.bass.b.y).toBe(yEnd);
    // String spread grows by exactly the board's width growth.
    const spreadNut = s.treble.a.x - s.bass.a.x;
    const spreadEnd = s.treble.b.x - s.bass.b.x;
    expect(spreadNut).toBeCloseTo(44 - 7, 12);
    expect(spreadEnd - spreadNut).toBeCloseTo((10 * yEnd) / 322.5, 9);
  });

  it('places the bass string on the −X side and the treble string on the +X side', () => {
    const s = outerStrings(paramsFromPreset('nylon'));
    expect(s.bass.a.x).toBeLessThan(0);
    expect(s.treble.a.x).toBeGreaterThan(0);
  });
});
