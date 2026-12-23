import type { FretboardParams } from '../params';
import { edgePoint, type CrossLine } from './fan';
import type { Fret } from './frets';
import { widthAt } from './outline';
import type { Slot } from './slots';
import { crownThicknessAt, radiusAt } from './surface';

/** Measures of the board at one fret (Dimensions tab, and the fret hover of iteration 13). */
export interface FretMeasures {
  number: number;
  /** Distance from the nut. */
  fromNut: number;
  /** Distance from the previous fret (from the nut for fret 1). */
  fromPrevious: number;
  /** Board width at the fret. */
  width: number;
  /** Length of the slot (or fret line); `null` if the board has none. */
  slotLength: number | null;
  /** Local radius; `null` on a flat board. */
  radius: number | null;
  /** Thickness on the centerline (edge thickness + crown). */
  crownThickness: number;
  /**
   * Fanned board (iteration 22): the distances along each edge; `fromNut` and `fromPrevious` are
   * then measured on the centerline.
   */
  sides?: { treble: EdgeDistances; bass: EdgeDistances };
}

export type EdgeDistances = Pick<EdgeFretMark, 'fromNut' | 'fromPrevious'>;

export function fretMeasures(
  p: FretboardParams,
  frets: Fret[],
  slots: Slot[],
  edges: { bass: EdgeFretMark[]; treble: EdgeFretMark[] } | null = null,
): FretMeasures[] {
  const at = (marks: EdgeFretMark[], n: number): EdgeDistances => {
    const m = marks.find((k) => k.fret === n)!;
    return { fromNut: m.fromNut, fromPrevious: m.fromPrevious };
  };
  return frets.map((f, i) => {
    const slot = slots.find((s) => s.fret === f.number);
    return {
      ...(edges && {
        sides: { treble: at(edges.treble, f.number), bass: at(edges.bass, f.number) },
      }),
      number: f.number,
      fromNut: f.y,
      fromPrevious: f.y - (i === 0 ? 0 : frets[i - 1]!.y),
      width: widthAt(p, f.y),
      slotLength: slot ? slot.xMax - slot.xMin : null,
      radius: radiusAt(p, f.y),
      crownThickness: crownThicknessAt(p, f.y),
    };
  });
}

/** A fret end on one board edge, with its distances along that edge (iteration 22). */
export interface EdgeFretMark {
  /** Fret number; 0 is the nut line. */
  fret: number;
  /** Where the fret line meets the edge. */
  x: number;
  y: number;
  /** Distance from the nut along the edge (along Y, like the scale). */
  fromNut: number;
  /** Distance from the previous fret end (from the nut for fret 1). */
  fromPrevious: number;
}

/**
 * The fret ends on one edge (−1 bass, +1 treble), led by the nut (fret 0): the measures of a fanned
 * board, where each edge has its own distances (top view variant M-E1, iteration 22). On a
 * single-scale board both edges give the familiar distances from the nut.
 */
export function edgeFretMarks(
  p: FretboardParams,
  g: { frets: Fret[]; nutLine: CrossLine },
  side: -1 | 1,
): EdgeFretMark[] {
  const nut = edgePoint(p, g.nutLine, side);
  const marks: EdgeFretMark[] = [{ fret: 0, ...nut, fromNut: 0, fromPrevious: 0 }];
  for (const f of g.frets) {
    const end = side < 0 ? f.line.a : f.line.b;
    const prev = marks[marks.length - 1]!;
    marks.push({ fret: f.number, ...end, fromNut: end.y - nut.y, fromPrevious: end.y - prev.y });
  }
  return marks;
}
