import { paramsFromPreset } from '../presets';
import { profileAt } from './section';
import { sectionArea } from './volume';

describe('profileAt', () => {
  it('spans the board width, from the bottom to the top surface', () => {
    const p = paramsFromPreset('steel');
    const s = profileAt(p, 0, 10);
    expect(s).toHaveLength(13);
    expect(s[0]).toEqual({ x: -22, z: 0 });
    expect(s[1]).toEqual({ x: 22, z: 0 });
    expect(s[2]).toEqual({ x: 22, z: expect.closeTo(5, 12) });
    expect(s[7]).toEqual({ x: 0, z: expect.closeTo(5.5957625, 6) });
    expect(s[12]).toEqual({ x: -22, z: expect.closeTo(5, 12) });
  });

  it('polygon area approximates the exact section area', () => {
    const p = paramsFromPreset('steel');
    const s = profileAt(p, 300, 1000);
    const area =
      s.reduce((acc, a, i) => {
        const b = s[(i + 1) % s.length]!;
        return acc + a.x * b.z - b.x * a.z;
      }, 0) / 2;
    expect(area).toBeCloseTo(sectionArea(p, 300), 3);
  });
});
