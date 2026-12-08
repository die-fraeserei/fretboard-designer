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
