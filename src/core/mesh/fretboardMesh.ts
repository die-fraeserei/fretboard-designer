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
  /** Blind holes in the glue face, e.g. the index pin holes (iteration 19). */
  holes?: MeshHole[];
}

/** A round blind hole in the glue face (z = 0), `depth` deep. */
export interface MeshHole {
  x: number;
  y: number;
  radius: number;
  depth: number;
}

/** Wood kept around a hole inside its patch of the grid, and the segments of its circle. */
const HOLE_MARGIN = 1;
const HOLE_SEGMENTS = 32;
/** A hole never reaches closer than this to the bottom of a slot above it (the mesh stays valid). */
const HOLE_SLOT_CLEARANCE = 0.05;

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
 *
 * Holes in the glue face (iteration 19) each get a patch of grid cells, bounded by extra rows and
 * columns just outside the hole. The bottom face of a patch is an annulus between its boundary and
 * the hole's circle; the hole has a wall and a floor. Holes that would leave the board, overlap
 * another patch or reach a slot are clipped: a hole closer to a slot bottom is made shallower, one
 * outside the board or overlapping is left out (validation reports these, §8.12).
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

  // --- Holes in the glue face (iteration 19) ----------------------------------------------------------
  const holes = (options.holes ?? []).flatMap((h) => {
    const e = h.radius + HOLE_MARGIN;
    const hw = Math.min(halfWidthAt(p, h.y - e), halfWidthAt(p, h.y + e));
    if (h.y - e <= yStart || h.y + e >= yEnd || Math.abs(h.x) + e >= hw) return [];
    // The floor stays below every cavity above the hole.
    let depth = h.depth;
    for (const c of cavities) {
      if (c.y1 <= h.y - h.radius || c.y0 >= h.y + h.radius) continue;
      for (const x of [h.x - h.radius, h.x + h.radius]) {
        for (const y of [Math.max(c.y0, h.y - h.radius), Math.min(c.y1, h.y + h.radius)]) {
          depth = Math.min(depth, c.bottom(surfaceZ(p, x, y)) - HOLE_SLOT_CLEARANCE);
        }
      }
    }
    return depth > HOLE_SLOT_CLEARANCE ? [{ ...h, depth, e }] : [];
  });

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
  // Each hole's patch is bounded by two rows (unless a row is already there).
  const ROW_SNAP = 1e-6;
  const addRow = (y: number) => {
    if (!rows.some((r) => Math.abs(r - y) < ROW_SNAP)) rows.push(y);
  };
  for (const h of holes) {
    addRow(h.y - h.e);
    addRow(h.y + h.e);
  }
  rows.sort((a, b) => a - b);
  const rowIndex = (y: number) => rows.findIndex((r) => Math.abs(r - y) < ROW_SNAP);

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
  const holeU = holes.map((h) => {
    const hw = halfWidthAt(p, h.y);
    return [addColumn((h.x - h.e) / hw), addColumn((h.x + h.e) / hw)] as const;
  });
  const U = cols.sort((a, b) => a - b);
  const nu = U.length - 1;
  const nv = rows.length - 1;

  // Patches of grid cells, one per hole: cells i0 ≤ i < i1, j0 ≤ j < j1. Overlapping ones are dropped.
  interface Patch {
    hole: (typeof holes)[number];
    i0: number;
    i1: number;
    j0: number;
    j1: number;
  }
  const patches: Patch[] = [];
  holes.forEach((hole, k) => {
    const patch = {
      hole,
      i0: U.indexOf(holeU[k]![0]),
      i1: U.indexOf(holeU[k]![1]),
      j0: rowIndex(hole.y - hole.e),
      j1: rowIndex(hole.y + hole.e),
    };
    const overlaps = patches.some(
      (q) => patch.i0 < q.i1 && q.i0 < patch.i1 && patch.j0 < q.j1 && q.j0 < patch.j1,
    );
    if (!overlaps && patch.i0 > 0 && patch.i1 < nu && patch.j0 > 0 && patch.j1 < nv) {
      patches.push(patch);
    }
  });
  const patchOfCell = (i: number, j: number) =>
    patches.find((q) => i >= q.i0 && i < q.i1 && j >= q.j0 && j < q.j1);
  const insidePatch = (i: number, j: number) =>
    patches.some((q) => i > q.i0 && i < q.i1 && j > q.j0 && j < q.j1);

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
      // Grid points inside a hole patch are not part of the bottom face.
      if (!insidePatch(i, j)) D[g] = addVertex([x, y, 0]);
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
      if (!patchOfCell(i, j)) quad(D[g00]!, D[g10]!, D[g11]!, D[g01]!, DOWN);
    }
  }

  // Holes: the bottom face of each patch as an annulus around the hole, the wall and the floor.
  const holeIdx: number[] = [];
  for (const { hole, i0, i1, j0, j1 } of patches) {
    // Patch boundary, counter-clockwise seen from above (+Z).
    const boundary: number[] = [];
    for (let i = i0; i < i1; i++) boundary.push(D[gridIndex(i, j0)]!);
    for (let j = j0; j < j1; j++) boundary.push(D[gridIndex(i1, j)]!);
    for (let i = i1; i > i0; i--) boundary.push(D[gridIndex(i, j1)]!);
    for (let j = j1; j > j0; j--) boundary.push(D[gridIndex(i0, j)]!);
    const angle = (k: number) => {
      const [x, y] = vtx(k);
      return Math.atan2(y - hole.y, x - hole.x);
    };
    const mouth: number[] = [];
    const floor: number[] = [];
    for (let k = 0; k < HOLE_SEGMENTS; k++) {
      const a = -Math.PI + (2 * Math.PI * k) / HOLE_SEGMENTS;
      const [x, y] = [hole.x + hole.radius * Math.cos(a), hole.y + hole.radius * Math.sin(a)];
      mouth.push(addVertex([x, y, 0]));
      floor.push(addVertex([x, y, hole.depth]));
    }
    const centre = addVertex([hole.x, hole.y, hole.depth]);
    // Annulus: zip both loops (both counter-clockwise, the boundary starting at the point nearest
    // in angle to the circle's first point), always taking the shorter diagonal.
    const start = boundary.reduce(
      (best, k, n) =>
        Math.abs(angle(k) + Math.PI) < Math.abs(angle(boundary[best]!) + Math.PI) ? n : best,
      0,
    );
    const outer = [...boundary.slice(start), ...boundary.slice(0, start)];
    const dist = (u: number, v: number) => {
      const [ux, uy] = vtx(u);
      const [vx, vy] = vtx(v);
      return Math.hypot(ux - vx, uy - vy);
    };
    let a = 0;
    let b = 0;
    while (a < outer.length || b < mouth.length) {
      const oa = outer[a % outer.length]!;
      const mb = mouth[b % mouth.length]!;
      const advanceA =
        b === mouth.length ||
        (a < outer.length &&
          dist(outer[(a + 1) % outer.length]!, mb) <= dist(oa, mouth[(b + 1) % mouth.length]!));
      if (advanceA) {
        tri(oa, outer[(a + 1) % outer.length]!, mb, DOWN);
        a++;
      } else {
        tri(oa, mb, mouth[(b + 1) % mouth.length]!, DOWN);
        b++;
      }
    }
    // Wall (facing the hole's axis) and floor (facing down, into the hole).
    const first = idx.length;
    for (let k = 0; k < HOLE_SEGMENTS; k++) {
      const n = (k + 1) % HOLE_SEGMENTS;
      const [mx, my] = vtx(mouth[k]!);
      const [nx, ny] = vtx(mouth[n]!);
      const inward: Vec3 = [hole.x - (mx + nx) / 2, hole.y - (my + ny) / 2, 0];
      quad(mouth[k]!, mouth[n]!, floor[n]!, floor[k]!, inward);
      tri(floor[k]!, floor[n]!, centre, DOWN);
    }
    holeIdx.push(...idx.slice(first));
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

  return {
    positions: Float64Array.from(pos),
    indices: Uint32Array.from(idx),
    ...(holeIdx.length > 0 && { holeIndices: Uint32Array.from(holeIdx) }),
  };
}
