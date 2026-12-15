import {
  formatInputValue,
  formatLength,
  formatMeasure,
  fromMm,
  parseInputValue,
  toMm,
} from './units';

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

describe('input values', () => {
  it('formats without trailing zeros', () => {
    expect(formatInputValue(650, 'mm')).toBe('650');
    expect(formatInputValue(406.5, 'mm')).toBe('406.5');
    expect(formatInputValue(406.5, 'in')).toBe('16.0039');
    expect(formatInputValue(647.7, 'in')).toBe('25.5');
  });

  it('parses decimal point and decimal comma', () => {
    expect(parseInputValue('406.5', 'mm')).toBe(406.5);
    expect(parseInputValue(' 0,6 ', 'mm')).toBe(0.6);
    expect(parseInputValue('25.5', 'in')).toBeCloseTo(647.7, 12);
    expect(parseInputValue('.5', 'mm')).toBe(0.5);
    expect(parseInputValue('-1', 'mm')).toBe(-1);
  });

  it('rejects non-numbers', () => {
    for (const text of ['', ' ', 'abc', '1.2.3', '1e3', '12mm', '-']) {
      expect(parseInputValue(text, 'mm')).toBeNull();
    }
  });

  it('formats drawing measures as numbers only: 0.1 mm or 0.001 in', () => {
    expect(formatMeasure(322.5, 'mm')).toBe('322.5');
    expect(formatMeasure(44, 'mm')).toBe('44.0');
    expect(formatMeasure(25.4 * 2.0473, 'in')).toBe('2.047');
  });
});
