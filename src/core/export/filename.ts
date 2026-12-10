import type { FretboardParams } from '../params';
import { formatInputValue, type LengthUnit } from '../units';

/**
 * e.g. `fretboard-steel-645mm.dxf`, `fretboard-steel-25.3937in.stl` or, with a suffix,
 * `fretboard-steel-645mm-fret-slots.nc`.
 */
export function exportFilename(
  p: FretboardParams,
  unit: LengthUnit,
  extension: string,
  suffix?: string,
): string {
  const type =
    p.instrumentType
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom';
  const tail = suffix ? `-${suffix}` : '';
  return `fretboard-${type}-${formatInputValue(p.scaleLength, unit)}${unit}${tail}.${extension}`;
}
