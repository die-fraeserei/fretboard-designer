import { paramsFromPreset } from '../presets';
import { boardLength, halfWidthAt, outline, widthAt } from './outline';

describe('outline', () => {
  const nylon = paramsFromPreset('nylon');
  const steel = paramsFromPreset('steel');

  it('has the configured width at the nut and at the 12th fret', () => {
    expect(widthAt(nylon, 0)).toBe(52);
    expect(widthAt(nylon, 325)).toBeCloseTo(62, 12);
    expect(widthAt(steel, 0)).toBe(44);
    expect(widthAt(steel, 322.5)).toBeCloseTo(54, 12);
  });

  it('is as long as the last fret plus the extra length', () => {
    expect(boardLength(nylon)).toBeCloseTo(433.0885236973694 + 15, 9);
    expect(boardLength(steel)).toBeCloseTo(441.8377307044517 + 15, 9);
  });

  it('extrapolates the taper beyond the 12th fret', () => {
    expect(widthAt(nylon, boardLength(nylon))).toBeCloseTo(65.78733919068829, 9);
    expect(widthAt(steel, boardLength(steel))).toBeCloseTo(58.1655110295954, 9);
  });

  it('supports a board that narrows (width at 12th < width at nut)', () => {
    const p = { ...nylon, widthAt12: 50 };
    expect(widthAt(p, 325)).toBeCloseTo(50, 12);
    expect(widthAt(p, 650)).toBeCloseTo(48, 12);
  });

  it('is a counter-clockwise trapezoid: bass-nut, treble-nut, treble-end, bass-end', () => {
    const pts = outline(steel);
    const yEnd = boardLength(steel);
    expect(pts).toEqual([
      { x: -22, y: 0 },
      { x: 22, y: 0 },
      { x: halfWidthAt(steel, yEnd), y: yEnd },
      { x: -halfWidthAt(steel, yEnd), y: yEnd },
    ]);
    // Shoelace formula: positive signed area = counter-clockwise.
    const area =
      pts.reduce((acc, a, i) => {
        const b = pts[(i + 1) % pts.length]!;
        return acc + a.x * b.y - b.x * a.y;
      }, 0) / 2;
    expect(area).toBeGreaterThan(0);
    expect(area).toBeCloseTo(((44 + widthAt(steel, yEnd)) / 2) * yEnd, 9);
  });
});
