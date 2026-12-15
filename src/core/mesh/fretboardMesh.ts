import type { FretboardParams } from '../params';
import { boardEnd, boardStart, halfWidthAt } from '../geometry/outline';
import { nutSlot } from '../geometry/nut';
import { slots as computeSlots } from '../geometry/slots';
import { surfaceZ } from '../geometry/surface';
import type { TriangleMesh } from './types';

export interface MeshOptions {
  /** Number of segments across the width (resolution of the radius). */
  widthSegments?: number;
  /** Maximum row spacing along the length (mm). */
  maxRowSpacing?: number;
}

type Vec3 = [number, number, number];

/**
 * A cavity in the top: a fret slot (bottom at a constant depth below the surface) or the nut slot
 * (flat bottom, iteration 16). It spans the rows from `y0` to `y1`.
 */
interface Cavity {
  y0: number;
  y1: number;
  blind: boolean;
  /** Blind slots: the slot end, and the half width at the narrower slot edge. */
  xMax: number;
  hwNarrow: number;
  /** Z of the bottom at a point whose top surface is at `z`. */
  bottom: (z: number) => number;
}

/**
 * Builds a closed (watertight), consistently oriented triangle mesh of the fretboard with fret slot cavities.
 *
 * Structure: a grid of rows (Y) and columns (U, a fraction of the half width, so the board edges are
 * exactly u = ±1). Every grid cell is either solid (top at the surface) or part of a slot (top at
 * surface − depth). Each grid point gets up to three vertices: T (top surface), B (slot bottom), D (z = 0).
 * Faces: top and slot-bottom cells, the bottom face, vertical walls between solid and slot cells, and the
 * four side walls, which are triangulated as "ladders" between the vertical vertex chains so that no
 * T-junctions occur.
 *
 * Slot rows coincide exactly with the slot edges. Blind slot ends lie on a column u = xMax / hw_narrow, so
 * they are exact at the slot's narrower edge and at most a few µm further out at the wider edge (the
 * binding is therefore never thinner than `bindingWidth`).
 */
export function buildFretboardMesh(p: FretboardParams, options: MeshOptions = {}): TriangleMesh {
  const widthSegments = options.widthSegments ?? 24;
  const maxRowSpacing = options.maxRowSpacing ?? 10;
  const yStart = boardStart(p);
  const yEnd = boardEnd(p);
  const cavities: Cavity[] = computeSlots(p).map((s) => ({
    y0: s.y - s.width / 2,
    y1: s.y + s.width / 2,
    blind: s.blind,
    xMax: s.xMax,
    hwNarrow: Math.min(halfWidthAt(p, s.y - s.width / 2), halfWidthAt(p, s.y + s.width / 2)),
    bottom: (z) => z - s.depth,
  }));
  const nut = nutSlot(p);
  if (nut) {
    cavities.push({
      y0: nut.yStart,
      y1: nut.yEnd,
      blind: false,
      xMax: 0,
      hwNarrow: 0,
      bottom: () => nut.bottomZ,
    });
  }

  // --- Rows (Y) -------------------------------------------------------------------------------------
  // An open nut slot starts at the head end: its start is no extra break.
  const breaks = [yStart, yEnd];
  for (const c of cavities) breaks.push(c.y0, c.y1);
  breaks.sort((a, b) => a - b);
  breaks.splice(1, breaks[1] === yStart ? 1 : 0);
  const rows: number[] = [];
  for (let k = 0; k < breaks.length - 1; k++) {
    const a = breaks[k]!;
    const b = breaks[k + 1]!;
    if (b - a <= 0) throw new Error('Slots overlap or touch the board ends');
    const n = Math.max(1, Math.ceil((b - a) / maxRowSpacing));
    for (let i = 0; i < n; i++) rows.push(a + ((b - a) * i) / n);
  }
  rows.push(yEnd);

  // Cavity per row cell (cell j lies between rows[j] and rows[j+1]); the nut slot spans several.
  const slotOfRow: (Cavity | undefined)[] = new Array(rows.length - 1);
  for (const c of cavities) {
    const j0 = rows.indexOf(c.y0);
    const j1 = rows.indexOf(c.y1);
    if (j0 < 0 || j1 <= j0) throw new Error('Slot rows not found');
    for (let j = j0; j < j1; j++) slotOfRow[j] = c;
  }

  // --- Columns (U) ----------------------------------------------------------------------------------
  // Columns closer than COLUMN_SNAP (in u, i.e. well below 1 µm) are merged to avoid sliver triangles;
  // a blind slot end then uses the existing column. The board edges u = ±1 always stay exact.
  const COLUMN_SNAP = 1e-5;
  const blindU = new Map<Cavity, number>();
  const cols: number[] = [];
  const addColumn = (u: number): number => {
    const near = cols.find((c) => Math.abs(c - u) < COLUMN_SNAP);
    if (near !== undefined) return near;
    cols.push(u);
    return u;
  };
  for (let i = 0; i <= widthSegments; i++) addColumn(-1 + (2 * i) / widthSegments);
  for (const c of cavities) {
    if (!c.blind) continue;
    const u = addColumn(c.xMax / c.hwNarrow);
    addColumn(-u);
    blindU.set(c, u);
  }
  const U = cols.sort((a, b) => a - b);
  const nu = U.length - 1;
  const nv = rows.length - 1;

  const isSlotCell = (i: number, j: number): Cavity | undefined => {
    if (i < 0 || j < 0 || i >= nu || j >= nv) return undefined;
    const s = slotOfRow[j];
    if (!s) return undefined;
    if (!s.blind) return s;
    const u = blindU.get(s)!;
    return U[i]! >= -u - 1e-12 && U[i + 1]! <= u + 1e-12 ? s : undefined;
  };

  // --- Vertices -------------------------------------------------------------------------------------
  const pos: number[] = [];
  const addVertex = (v: Vec3) => {
    pos.push(v[0], v[1], v[2]);
    return pos.length / 3 - 1;
  };
  const gridIndex = (i: number, j: number) => j * (nu + 1) + i;
  const nPoints = (nu + 1) * (nv + 1);
  const T = new Int32Array(nPoints).fill(-1);
  const B = new Int32Array(nPoints).fill(-1);
  const D = new Int32Array(nPoints).fill(-1);

  for (let j = 0; j <= nv; j++) {
    const y = rows[j]!;
    const hw = halfWidthAt(p, y);
    for (let i = 0; i <= nu; i++) {
      const x = U[i]! * hw;
      const z = surfaceZ(p, x, y);
      const g = gridIndex(i, j);
      let solid = false;
      let slot: Cavity | undefined;
      for (const [ci, cj] of [
        [i - 1, j - 1],
        [i, j - 1],
        [i - 1, j],
        [i, j],
      ] as const) {
        if (ci < 0 || cj < 0 || ci >= nu || cj >= nv) continue;
        const s = isSlotCell(ci, cj);
        if (s) slot = s;
        else solid = true;
      }
      if (solid) T[g] = addVertex([x, y, z]);
      if (slot) B[g] = addVertex([x, y, slot.bottom(z)]);
      D[g] = addVertex([x, y, 0]);
    }
  }

  // --- Faces ----------------------------------------------------------------------------------------
  const idx: number[] = [];
  const vtx = (k: number): Vec3 => [pos[3 * k]!, pos[3 * k + 1]!, pos[3 * k + 2]!];
  /** Adds a triangle, flipping its winding if needed so that its normal points along `outward`. */
  const tri = (a: number, b: number, c: number, outward: Vec3) => {
    const [pa, pb, pc] = [vtx(a), vtx(b), vtx(c)];
    const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const n = [
      e1[1]! * e2[2]! - e1[2]! * e2[1]!,
      e1[2]! * e2[0]! - e1[0]! * e2[2]!,
      e1[0]! * e2[1]! - e1[1]! * e2[0]!,
    ];
    const dot = n[0]! * outward[0] + n[1]! * outward[1] + n[2]! * outward[2];
    if (dot >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  };
  const quad = (a: number, b: number, c: number, d: number, outward: Vec3) => {
    tri(a, b, c, outward);
    tri(a, c, d, outward);
  };

  const UP: Vec3 = [0, 0, 1];
  const DOWN: Vec3 = [0, 0, -1];

  // Top surface, slot bottoms and bottom face.
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const [g00, g10, g11, g01] = [
        gridIndex(i, j),
        gridIndex(i + 1, j),
        gridIndex(i + 1, j + 1),
        gridIndex(i, j + 1),
      ];
      const L = isSlotCell(i, j) ? B : T;
      quad(L[g00]!, L[g10]!, L[g11]!, L[g01]!, UP);
      quad(D[g00]!, D[g10]!, D[g11]!, D[g01]!, DOWN);
    }
  }

  // Walls between solid and slot cells, along row lines (faces ±Y) …
  for (let j = 1; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const below = isSlotCell(i, j - 1);
      const above = isSlotCell(i, j);
      if (!below === !above) continue;
      const [ga, gb] = [gridIndex(i, j), gridIndex(i + 1, j)];
      quad(B[ga]!, B[gb]!, T[gb]!, T[ga]!, [0, above ? 1 : -1, 0]);
    }
  }
  // … and along column lines (blind slot ends, faces ±X).
  for (let j = 0; j < nv; j++) {
    for (let i = 1; i < nu; i++) {
      const left = isSlotCell(i - 1, j);
      const right = isSlotCell(i, j);
      if (!left === !right) continue;
      const [ga, gb] = [gridIndex(i, j), gridIndex(i, j + 1)];
      quad(B[ga]!, B[gb]!, T[gb]!, T[ga]!, [right ? 1 : -1, 0, 0]);
    }
  }

  // Side walls: ladder triangulation between the vertical vertex chains of neighbouring boundary points.
  const chain = (g: number, slotStrip: boolean): number[] => {
    const c = [D[g]!];
    if (B[g]! >= 0) c.push(B[g]!);
    if (!slotStrip && T[g]! >= 0) c.push(T[g]!);
    return c;
  };
  const ladder = (left: number[], right: number[], outward: Vec3) => {
    let a = 0;
    let b = 0;
    while (a < left.length - 1 || b < right.length - 1) {
      const advanceLeft =
        b === right.length - 1 || (a < left.length - 1 && a / left.length <= b / right.length);
      if (advanceLeft) {
        tri(left[a]!, right[b]!, left[a + 1]!, outward);
        a++;
      } else {
        tri(left[a]!, right[b]!, right[b + 1]!, outward);
        b++;
      }
    }
  };
  const sideStrip = (g0: number, g1: number, slotStrip: boolean, outward: Vec3) =>
    ladder(chain(g0, slotStrip), chain(g1, slotStrip), outward);

  for (let j = 0; j < nv; j++) {
    sideStrip(gridIndex(0, j), gridIndex(0, j + 1), !!isSlotCell(0, j), [-1, 0, 0]);
    sideStrip(gridIndex(nu, j), gridIndex(nu, j + 1), !!isSlotCell(nu - 1, j), [1, 0, 0]);
  }
  for (let i = 0; i < nu; i++) {
    sideStrip(gridIndex(i, 0), gridIndex(i + 1, 0), !!isSlotCell(i, 0), [0, -1, 0]);
    sideStrip(gridIndex(i, nv), gridIndex(i + 1, nv), !!isSlotCell(i, nv - 1), [0, 1, 0]);
  }

  return { positions: Float64Array.from(pos), indices: Uint32Array.from(idx) };
}
