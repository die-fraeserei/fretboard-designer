import type { FretboardParams } from '../params';
import { fretDistance } from './scale';
import type { Point2 } from './types';

/**
 * Fanned frets (multiscale, iteration 22; docs/design.md §6.10).
 *
 * Every fret, the nut and the board ends are straight lines across the board, written as
 * `y(x) = y + slope · x`: `y` is where the line crosses the centreline, `slope` = dy/dx. On a
 * single-scale board every slope is 0 and `y` is the familiar distance from the nut.
 *
 * The model (symmetric outline): the board outline is today's linear taper `hw(y)`, symmetric about
 * the centreline; the outer strings are the edges offset by the edge distances. Each outer string
 * has its own scale length, measured along Y; fret n lies at `nut + f(n) · scale` on each string, with
 * `f(n) = 1 − 2^(−n/12)`. Fret n is the straight line through its points on the two outer strings.
 * The fret `perpendicularFret` has the same Y on both strings, and Y = 0 is where the nut line crosses
 * the centreline. The taper references the 12th fret where it crosses the centreline, which depends on
 * the fan itself: a short fixed-point iteration solves both.
 */

/** A straight line across the board: y(x) = y + slope · x. */
export interface CrossLine {
  /** Y where the line crosses the centreline. */
  y: number;
  /** dy/dx; 0 = perpendicular to the centreline. */
  slope: number;
}

/** Scale fraction of fret n in 12-TET: the fret is at f(n) · scale from the nut. */
export function scaleFraction(n: number): number {
  return 1 - 2 ** (-n / 12);
}

/** Y of the line at x. */
export function lineY(line: CrossLine, x: number): number {
  return line.y + line.slope * x;
}

/** The line parallel to `line`, shifted along Y by `dy`. */
export function shiftLine(line: CrossLine, dy: number): CrossLine {
  return { y: line.y + dy, slope: line.slope };
}

/** True if the board has fanned frets (two different scales). */
export function isFanned(p: FretboardParams): boolean {
  return p.multiscale && p.scaleBass !== p.scaleTreble;
}

/** The scale lengths of the bass and treble strings (both the scale length on a single-scale board). */
export function scales(p: FretboardParams): { bass: number; treble: number } {
  return p.multiscale
    ? { bass: p.scaleBass, treble: p.scaleTreble }
    : { bass: p.scaleLength, treble: p.scaleLength };
}

/** The solved layout of the outer strings. */
export interface ScaleLayout {
  bass: number;
  treble: number;
  /** Y of the nut on the bass and treble outer strings. */
  bassNut: number;
  trebleNut: number;
  /** Y where the 12th fret crosses the centreline: the reference of the width and radius taper. */
  twelfthY: number;
}

type LayoutKey = readonly number[];
let cache: { key: LayoutKey; layout: ScaleLayout } | null = null;

/** The scale layout; cached for the last parameter values (the taper calls it very often). */
export function scaleLayout(p: FretboardParams): ScaleLayout {
  const { bass, treble } = scales(p);
  if (bass === treble) {
    return { bass, treble, bassNut: 0, trebleNut: 0, twelfthY: bass / 2 };
  }
  const key = [
    bass,
    treble,
    p.perpendicularFret,
    p.widthAtNut,
    p.widthAt12,
    p.edgeToBassString,
    p.edgeToTrebleString,
  ];
  if (cache && cache.key.every((v, i) => v === key[i])) return cache.layout;
  const layout = solveLayout(p, bass, treble);
  cache = { key, layout };
  return layout;
}

function solveLayout(p: FretboardParams, bass: number, treble: number): ScaleLayout {
  const eb = p.edgeToBassString;
  const et = p.edgeToTrebleString;
  const a = p.widthAtNut / 2;
  // The treble nut lies this much further along Y than the bass nut (same Y at the perpendicular fret).
  const d = scaleFraction(p.perpendicularFret) * (bass - treble);
  let twelfthY = (bass + treble) / 4;
  let bassNut = 0;
  for (let outer = 0; outer < 50; outer++) {
    const b = (p.widthAt12 - p.widthAtNut) / 2 / twelfthY;
    const xb = (y: number) => -(a + b * y) + eb;
    const xt = (y: number) => a + b * y - et;
    const crossing = (yb: number, yt: number) => {
      const x0 = xb(yb);
      return yb + ((yt - yb) * -x0) / (xt(yt) - x0);
    };
    // The nut crosses the centreline at y = 0: yb = −d · (−x_b) / (x_t − x_b), a contraction.
    for (let i = 0; i < 60; i++) {
      const next = bassNut - crossing(bassNut, bassNut + d);
      if (Math.abs(next - bassNut) < 1e-12) {
        bassNut = next;
        break;
      }
      bassNut = next;
    }
    const f = scaleFraction(12);
    const next = crossing(bassNut + f * bass, bassNut + d + f * treble);
    const done = Math.abs(next - twelfthY) < 1e-11;
    twelfthY = next;
    if (done) break;
  }
  return { bass, treble, bassNut, trebleNut: bassNut + d, twelfthY };
}

/** Half width at y from a layout (the same taper as `halfWidthAt`, without recursion). */
function halfWidth(p: FretboardParams, layout: ScaleLayout, y: number): number {
  return (p.widthAtNut + ((p.widthAt12 - p.widthAtNut) * y) / layout.twelfthY) / 2;
}

/** The points of fret n (any real n ≥ 0; 0 = the nut) on the bass and treble outer strings. */
export function fretPoints(p: FretboardParams, n: number): { bass: Point2; treble: Point2 } {
  const layout = scaleLayout(p);
  const f = scaleFraction(n);
  const yb = layout.bassNut + f * layout.bass;
  const yt = layout.trebleNut + f * layout.treble;
  return {
    bass: { x: -halfWidth(p, layout, yb) + p.edgeToBassString, y: yb },
    treble: { x: halfWidth(p, layout, yt) - p.edgeToTrebleString, y: yt },
  };
}

/** The line of fret n across the board (n = 0: the nut line; the 12-TET fraction for any real n). */
export function fretLine(p: FretboardParams, n: number): CrossLine {
  const { bass, treble } = scales(p);
  if (bass === treble) return { y: fretDistance(bass, n), slope: 0 };
  const { bass: b, treble: t } = fretPoints(p, n);
  const slope = (t.y - b.y) / (t.x - b.x);
  return { y: b.y - slope * b.x, slope };
}

/**
 * X where a line meets the board edge on one side (−1 bass, +1 treble), or the line `inset` inside it
 * (measured across, along X). Exact, as the taper is linear: x = ±hw(y + s·x) ∓ inset.
 */
export function edgeX(p: FretboardParams, line: CrossLine, side: -1 | 1, inset = 0): number {
  const layout = scaleLayout(p);
  // hw(y) at the centreline crossing, computed like halfWidthAt, so perpendicular lines are exact.
  const hw = halfWidth(p, layout, line.y);
  if (line.slope === 0) return side * (hw - inset);
  const b = (p.widthAt12 - p.widthAtNut) / 2 / layout.twelfthY;
  return (side * (hw - inset)) / (1 - side * b * line.slope);
}

/** The point where a line meets the board edge (or the line `inset` inside it). */
export function edgePoint(p: FretboardParams, line: CrossLine, side: -1 | 1, inset = 0): Point2 {
  const x = edgeX(p, line, side, inset);
  return { x, y: lineY(line, x) };
}

/** Fan angle of a line against the perpendicular, in degrees (0 = perpendicular). */
export function fanAngle(line: CrossLine): number {
  return (Math.atan(Math.abs(line.slope)) * 180) / Math.PI;
}
