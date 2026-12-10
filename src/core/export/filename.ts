import type { FretboardParams } from '../params';
import { formatInputValue, type LengthUnit } from '../units';

/** e.g. `fretboard-steel-645mm.dxf` or `fretboard-steel-25.3937in.stl`. */
export function exportFilename(p: FretboardParams, unit: LengthUnit, extension: string): string {
  const type =
    p.instrumentType
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom';
  return `fretboard-${type}-${formatInputValue(p.scaleLength, unit)}${unit}.${extension}`;
}
