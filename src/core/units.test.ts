import { formatLength, fromMm, toMm } from './units';

describe('units', () => {
  it('converts mm to inches and back', () => {
    expect(fromMm(25.4, 'in')).toBeCloseTo(1, 12);
    expect(toMm(25.5, 'in')).toBeCloseTo(647.7, 12);
    expect(toMm(fromMm(650, 'in'), 'in')).toBeCloseTo(650, 12);
    expect(fromMm(650, 'mm')).toBe(650);
  });

  it('formats lengths per unit', () => {
    expect(formatLength(650, 'mm')).toBe('650.00 mm');
    expect(formatLength(647.7, 'in')).toBe('25.500 in');
  });
});
