import type { FretboardParams } from '../params';
import { halfWidthAt } from './outline';
import { surfaceZ } from './surface';
import type { Point2 } from './types';

/** A point in a cross-section plane: x across the board, z = height. */
export interface SectionPoint {
  x: number;
  z: number;
}

/**
 * Board profile (without slots) at position y, as a closed polygon, counter-clockwise when seen from the
 * nut looking towards the body: bottom-bass, bottom-treble, then the top surface from treble back to bass.
 */
export function profileAt(p: FretboardParams, y: number, samples = 48): SectionPoint[] {
  const hw = halfWidthAt(p, y);
  const pts: SectionPoint[] = [
    { x: -hw, z: 0 },
    { x: hw, z: 0 },
  ];
  for (let i = 0; i <= samples; i++) {
    const x = hw - (2 * hw * i) / samples;
    pts.push({ x, z: surfaceZ(p, x, y) });
  }
  return pts;
}

/** Converts a profile to plain 2D points (x, z → x, y), e.g. for polygon utilities. */
export function sectionToPoints(section: SectionPoint[]): Point2[] {
  return section.map(({ x, z }) => ({ x, y: z }));
}
