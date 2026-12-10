/** All geometry is stored in millimetres; conversion happens only at the UI / export boundary. */
export type LengthUnit = 'mm' | 'in';

export const MM_PER_INCH = 25.4;

export function fromMm(valueMm: number, unit: LengthUnit): number {
  return unit === 'mm' ? valueMm : valueMm / MM_PER_INCH;
}

export function toMm(value: number, unit: LengthUnit): number {
  return unit === 'mm' ? value : value * MM_PER_INCH;
}

/** Display precision: 2 decimals for mm, 3 for inches. */
export function formatLength(valueMm: number, unit: LengthUnit): string {
  const digits = unit === 'mm' ? 2 : 3;
  return `${fromMm(valueMm, unit).toFixed(digits)} ${unit}`;
}

/** Decimals shown in input fields: enough to round-trip typical luthier values. */
const INPUT_DIGITS: Record<LengthUnit, number> = { mm: 3, in: 4 };

/** Value for an input field in the given unit, without trailing zeros (e.g. 406.5 mm → "16.0039" in). */
export function formatInputValue(valueMm: number, unit: LengthUnit): string {
  return String(Number(fromMm(valueMm, unit).toFixed(INPUT_DIGITS[unit])));
}

/**
 * Parses user input in the given unit and returns mm, or `null` if it is not a number.
 * Accepts a decimal comma (German keyboards) as well as a decimal point.
 */
export function parseInputValue(text: string, unit: LengthUnit): number | null {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
  return toMm(Number(normalized), unit);
}
