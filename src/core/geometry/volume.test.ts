import { paramsFromPreset } from '../presets';
import { boardLength, widthAt } from './outline';
import { slots } from './slots';
import { sectionArea, boardVolume } from './volume';

describe('volume', () => {
  it('flat board: trapezoid area × T minus slots', () => {
    const p = paramsFromPreset('nylon');
    const yEnd = boardLength(p);
    const area = ((widthAt(p, 0) + widthAt(p, yEnd)) / 2) * yEnd;
    const slotVolume = slots(p).reduce((a, s) => a + 2.5 * 0.6 * (s.xMax - s.xMin), 0);
    expect(boardVolume(p)).toBeCloseTo(area * 5 - slotVolume, 6);
  });

  it('radiused section area = rectangle at edge thickness + circular segment', () => {
    const p = paramsFromPreset('steel');
    // Circular segment area over chord c = 44 with R = 406.5: R²·acos((R−s)/R) − (R−s)·c/2
    const r = 406.5;
    const s = r - Math.sqrt(r * r - 22 * 22);
    const segment = r * r * Math.acos((r - s) / r) - (r - s) * 22;
    expect(sectionArea(p, 0)).toBeCloseTo(44 * 5 + segment, 9);
  });
});
