import { sideDotToolDiameter } from '../config/camStrategy';
import { LIMITS } from '../config/limits';
import { SIDE_DOT_CONFIG } from '../config/sideDots';
import { edgePoint, fretLine } from './geometry/fan';
import { hasZeroFret } from './geometry/outline';
import { slotHalfSpanY } from './geometry/slots';
import type { Point2 } from './geometry/types';
import type { FretboardParams, SideDot, SideDotFret } from './params';

/**
 * Side dots (iteration 24, docs/design.md §6.13): dots in the bass edge, between two frets. All
 * positions along the edge are distances along the (straight, tapered) bass edge from the point
 * where the nut line (fret 0) meets it; across the edge, from the glue face.
 */

/** A new dot: the default diameter, centred in the edge thickness, the default depth. */
export function newSideDot(p: Pick<FretboardParams, 'thickness'>): SideDot {
  return {
    diameter: SIDE_DOT_CONFIG.diameter,
    position: 'center',
    distance: p.thickness / 2,
    depth: null,
  };
}

/** The dots of one fret, centred, with `count` new dots. */
export function newSideDotFret(
  p: Pick<FretboardParams, 'thickness'>,
  fret: number,
  count = 1,
): SideDotFret {
  return {
    fret,
    align: 'center',
    offset: SIDE_DOT_CONFIG.offset,
    spacing: SIDE_DOT_CONFIG.spacing,
    dots: Array.from({ length: count }, () => newSideDot(p)),
  };
}

/** The standard pattern of side-dots.json, for the frets the board has. */
export function standardSideDots(
  p: Pick<FretboardParams, 'thickness' | 'fretCount'>,
): SideDotFret[] {
  return SIDE_DOT_CONFIG.pattern
    .filter((e) => e.fret <= p.fretCount)
    .map((e) => newSideDotFret(p, e.fret, e.dots));
}

/** The bass edge: its point at the nut line and its direction (unit vector towards the body). */
export function bassEdge(p: FretboardParams): { origin: Point2; dir: Point2 } {
  const origin = edgePoint(p, fretLine(p, 0), -1);
  const far = edgePoint(p, fretLine(p, Math.max(1, p.fretCount)), -1);
  const len = Math.hypot(far.x - origin.x, far.y - origin.y);
  return { origin, dir: { x: (far.x - origin.x) / len, y: (far.y - origin.y) / len } };
}

/** Distance along the bass edge from the nut line to fret n (any real n ≥ 0). */
export function fretAlongEdge(p: FretboardParams, n: number): number {
  const { origin, dir } = bassEdge(p);
  const q = edgePoint(p, fretLine(p, n), -1);
  return (q.x - origin.x) * dir.x + (q.y - origin.y) * dir.y;
}

/** Half the width of fret n's slot (or fret line) along the bass edge; 0 where there is none. */
export function fretHalfSpan(p: FretboardParams, n: number): number {
  if (n === 0 && !hasZeroFret(p)) return 0;
  if (p.fretless && !p.fretLines) return 0;
  const width = p.fretless ? p.fretLineWidth : p.fretSlotWidth;
  return slotHalfSpanY({ width, slope: fretLine(p, n).slope });
}

/** Depth of a dot: its own, or the default of side-dots.json. */
export function dotDepth(dot: SideDot): number {
  return dot.depth ?? SIDE_DOT_CONFIG.depth;
}

/** Height of a dot's centre above the glue face. */
export function dotHeight(p: Pick<FretboardParams, 'thickness'>, dot: SideDot): number {
  if (dot.position === 'center') return p.thickness / 2;
  return dot.position === 'bottom' ? dot.distance : p.thickness - dot.distance;
}

/** A placed side dot. */
export interface PlacedSideDot {
  fret: number;
  /** Index within its fret. */
  index: number;
  /** Distance along the bass edge from the nut line to the dot centre. */
  s: number;
  /** The dot centre on the bass edge, in board coordinates; `z` above the glue face. */
  x: number;
  y: number;
  z: number;
  diameter: number;
  depth: number;
  /** Unit vector along the edge (towards the body) and into the board (perpendicular to the edge). */
  along: Point2;
  inward: Point2;
}

/** Centres of the dots of one fret along the edge. */
export function dotCentres(p: FretboardParams, f: SideDotFret): number[] {
  const a = fretAlongEdge(p, f.fret - 1);
  const b = fretAlongEdge(p, f.fret);
  const n = f.dots.length;
  return f.dots.map((_, i) => {
    if (f.align === 'left') return a + f.offset + i * f.spacing;
    if (f.align === 'right') return b - f.offset - (n - 1 - i) * f.spacing;
    return (a + b) / 2 + (i - (n - 1) / 2) * f.spacing;
  });
}

/** All side dots of the board (none while they are switched off), from the nut towards the body. */
export function placedSideDots(p: FretboardParams): PlacedSideDot[] {
  if (!p.sideDots) return [];
  const { origin, dir } = bassEdge(p);
  return [...p.sideDotFrets]
    .sort((a, b) => a.fret - b.fret)
    .filter((f) => f.fret >= 1 && f.fret <= p.fretCount)
    .flatMap((f) =>
      dotCentres(p, f).map((s, index) => {
        const dot = f.dots[index]!;
        return {
          fret: f.fret,
          index,
          s,
          x: origin.x + s * dir.x,
          y: origin.y + s * dir.y,
          z: dotHeight(p, dot),
          diameter: dot.diameter,
          depth: dotDepth(dot),
          along: dir,
          inward: { x: dir.y, y: -dir.x },
        };
      }),
    );
}

export const SIDE_DOT_FIELDS = [
  'fret',
  'spacing',
  'offset',
  'diameter',
  'distance',
  'depth',
] as const;
export type SideDotField = (typeof SIDE_DOT_FIELDS)[number];

export const SIDE_DOT_CODES = [
  'sideDotFretRange',
  'sideDotFretTwice',
  'mustBePositive',
  'mustNotBeNegative',
  'sideDotTooSmall',
  'sideDotEdgeWall',
  'sideDotDepthRange',
  'sideDotNearFret',
  'sideDotsOverlap',
] as const;
export type SideDotCode = (typeof SIDE_DOT_CODES)[number];

/**
 * A problem of a side dot: `fret` is the fret of the entry, `dot` the index of the dot (absent for
 * problems of the whole fret). `values` are in mm, like the parameter issues.
 */
export interface SideDotIssue {
  fret: number;
  dot?: number;
  field: SideDotField;
  code: SideDotCode;
  values?: Record<string, number>;
}

/**
 * Checks the side dots (iteration 24). The problems are shown at their fields in the Side dots tab
 * and block the side-dot program; the board itself stays valid (like the index pins, §8.12).
 * - whole frets from 1, once each (frets beyond the fret count are ignored, like in
 *   `placedSideDots`);
 * - a diameter of at least the drilling tool, a spacing > 0 and an offset ≥ 0;
 * - `minSideDotEdgeWall` of wood to the top face and the glue face, to the frets' slots (or the
 *   nut line) and between neighbouring dots;
 * - a depth from `minSideDotDepth` to the half width of the board at the dot.
 */
export function validateSideDots(p: FretboardParams): SideDotIssue[] {
  if (!p.sideDots) return [];
  const issues: SideDotIssue[] = [];
  const wall = LIMITS.minSideDotEdgeWall;
  const minDiameter = sideDotToolDiameter();
  const seen = new Set<number>();
  const { origin, dir } = bassEdge(p);
  for (const f of p.sideDotFrets) {
    // Frets beyond the fret count are kept for when the count goes up again, but not used.
    if (f.fret > p.fretCount) continue;
    if (!Number.isInteger(f.fret) || f.fret < 1) {
      issues.push({
        fret: f.fret,
        field: 'fret',
        code: 'sideDotFretRange',
        values: { max: p.fretCount },
      });
      continue;
    }
    if (seen.has(f.fret)) {
      issues.push({ fret: f.fret, field: 'fret', code: 'sideDotFretTwice' });
      continue;
    }
    seen.add(f.fret);
    if (f.dots.length > 1 && !(f.spacing > 0)) {
      issues.push({ fret: f.fret, field: 'spacing', code: 'mustBePositive' });
    }
    if (f.align !== 'center' && !(f.offset >= 0)) {
      issues.push({ fret: f.fret, field: 'offset', code: 'mustNotBeNegative' });
    }
    const centres = dotCentres(p, f);
    const fretEnds = [f.fret - 1, f.fret].map((n) => ({
      s: fretAlongEdge(p, n),
      half: fretHalfSpan(p, n),
    }));
    let nearFret = false;
    f.dots.forEach((dot, i) => {
      const r = dot.diameter / 2;
      if (!(dot.diameter > 0)) {
        issues.push({ fret: f.fret, dot: i, field: 'diameter', code: 'mustBePositive' });
        return;
      }
      if (dot.diameter < minDiameter - 1e-9) {
        issues.push({
          fret: f.fret,
          dot: i,
          field: 'diameter',
          code: 'sideDotTooSmall',
          values: { min: minDiameter },
        });
      }
      if (dot.position !== 'center' && !(dot.distance >= 0)) {
        issues.push({ fret: f.fret, dot: i, field: 'distance', code: 'mustNotBeNegative' });
      } else {
        const z = dotHeight(p, dot);
        if (z - r < wall - 1e-9 || z + r > p.thickness - wall + 1e-9) {
          issues.push({
            fret: f.fret,
            dot: i,
            field: dot.position === 'center' ? 'diameter' : 'distance',
            code: 'sideDotEdgeWall',
            values: { wall },
          });
        }
      }
      const s = centres[i]!;
      const x = origin.x + s * dir.x;
      // The hole must not reach the centreline half of the board: at most the half width there.
      const maxDepth = Math.abs(x);
      const depth = dotDepth(dot);
      if (!(depth >= LIMITS.minSideDotDepth - 1e-9 && depth <= maxDepth)) {
        issues.push({
          fret: f.fret,
          dot: i,
          field: 'depth',
          code: 'sideDotDepthRange',
          values: { min: LIMITS.minSideDotDepth, max: maxDepth },
        });
      }
      if (
        !nearFret &&
        (s - r < fretEnds[0]!.s + fretEnds[0]!.half + wall - 1e-9 ||
          s + r > fretEnds[1]!.s - fretEnds[1]!.half - wall + 1e-9)
      ) {
        nearFret = true;
        issues.push({
          fret: f.fret,
          field: f.align === 'center' ? 'spacing' : 'offset',
          code: 'sideDotNearFret',
          values: { wall },
        });
      }
    });
    for (let i = 1; i < f.dots.length; i++) {
      const gap =
        centres[i]! - centres[i - 1]! - (f.dots[i]!.diameter + f.dots[i - 1]!.diameter) / 2;
      if (f.spacing > 0 && gap < wall - 1e-9) {
        issues.push({ fret: f.fret, field: 'spacing', code: 'sideDotsOverlap', values: { wall } });
        break;
      }
    }
  }
  return issues;
}
