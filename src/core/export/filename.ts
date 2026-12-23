import type { FretboardParams } from '../params';
import { formatInputValue, type LengthUnit } from '../units';

/**
 * e.g. `fretboard-steel-645mm.dxf`, `fretboard-steel-25.3937in.stl` or, with a suffix,
 * `fretboard-steel-645mm-fret-slots.nc`. Multiscale (iteration 22): both scales, bass first, e.g.
 * `fretboard-steel-multiscale-673.1-647.7mm.dxf`.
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
  const scale = p.multiscale
    ? `${formatInputValue(p.scaleBass, unit)}-${formatInputValue(p.scaleTreble, unit)}`
    : formatInputValue(p.scaleLength, unit);
  return `fretboard-${type}-${scale}${unit}${tail}.${extension}`;
}
