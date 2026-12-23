import type { FretboardParams } from '../params';
import { edgeX, lineY, type CrossLine } from '../geometry/fan';
import { endLine, halfWidthAt, startLine } from '../geometry/outline';
import { nutSlot } from '../geometry/nut';
import { slotHalfSpanY, slots as computeSlots } from '../geometry/slots';
import { surfaceZ } from '../geometry/surface';
import { bassEdge, placedSideDots } from '../sideDots';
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
 * (flat bottom, iteration 16). It spans the rows from `y0` to `y1` (centreline crossings of its
 * sides, which have the given slope: slanted on a fanned board, iteration 22).
 */
interface Cavity {
  y0: number;
  y1: number;
  slope: number;
  blind: boolean;
  /** Blind slots: the slot ends. */
  xMin: number;
  xMax: number;
  /** Z of the bottom at a point whose top surface is at `z`. */
  bottom: (z: number) => number;
}

/** A grid row: a line across the board (perpendicular, or slanted on a fanned board). */
type Row = CrossLine;

/**
 * Builds a closed (watertight), consistently oriented triangle mesh of the fretboard with fret slot cavities.
 *
 * Structure: a grid of rows (lines across the board: perpendicular, or slanted on a fanned board,
 * iteration 22) and columns (U, from the bass edge u = −1 to the treble edge u = +1 along each row,
 * so the board edges are exact; on a perpendicular row x = u · hw). Every grid cell is either solid (top at the surface) or part of a slot (top at
 * surface − depth). Each grid point gets up to three vertices: T (top surface), B (slot bottom), D (z = 0).
 * Faces: top and slot-bottom cells, the bottom face, vertical walls between solid and slot cells, and the
 * four side walls, which are triangulated as "ladders" between the vertical vertex chains so that no
 * T-junctions occur.
 *
 * Slot rows coincide exactly with the slot edges. Blind slot ends lie on the columns of the slot ends
 * at the slot's narrower edge, so they are exact there and at most a few µm further in at the wider
 * edge (the binding is therefore never thinner than `bindingWidth`). Rows between two breaks
 * interpolate their crossing and slope, so they never cross.
 *
 * Holes in the glue face (iteration 19) each get a patch of grid cells, bounded by extra rows and
 * columns just outside the hole. The bottom face of a patch is an annulus between its boundary and
 * the hole's circle; the hole has a wall and a floor. Holes that would leave the board, overlap
 * another patch or reach a slot are clipped: a hole closer to a slot bottom is made shallower, one
 * outside the board or overlapping is left out (validation reports these, §8.12).
 *
 * Side dots (iteration 24) are holes in the bass side wall, perpendicular to the edge: each gets
 * a patch of the wall between two extra rows, an annulus around the hole, a wall and a floor. A dot
 * whose patch would reach a slot, leave the edge or overlap another one is left out (validation
 * reports these, §6.13).
 */
export function buildFretboardMesh(p: FretboardParams, options: MeshOptions = {}): TriangleMesh {
  const widthSegments = options.widthSegments ?? 24;
  const maxRowSpacing = options.maxRowSpacing ?? 10;
  const start = startLine(p);
  const end = endLine(p);
  const yStart = start.y;
  const cavities: Cavity[] = computeSlots(p).map((s) => {
    const half = slotHalfSpanY(s);
    return {
      y0: s.y - half,
      y1: s.y + half,
      slope: s.slope,
      blind: s.blind,
      xMin: s.xMin,
      xMax: s.xMax,
      bottom: (z) => z - s.depth,
    };
  });
  const nut = nutSlot(p);
  if (nut) {
    cavities.push({
      y0: nut.yStart,
      y1: nut.yEnd,
      slope: nut.slope,
      blind: false,
      xMin: 0,
      xMax: 0,
      bottom: () => nut.bottomZ,
    });
  }
  // Y of a cavity side at x.
  const cavityY = (c: Cavity, side: 'y0' | 'y1', x: number) => c[side] + c.slope * x;

  // --- Holes in the glue face (iteration 19) ----------------------------------------------------------
  const holes = (options.holes ?? []).flatMap((h) => {
    const e = h.radius + HOLE_MARGIN;
    const hw = Math.min(halfWidthAt(p, h.y - e), halfWidthAt(p, h.y + e));
    if (h.y - e <= lineY(start, h.x) || h.y + e >= lineY(end, h.x) || Math.abs(h.x) + e >= hw) {
      return [];
    }
    // The floor stays below every cavity above the hole.
    let depth = h.depth;
    for (const c of cavities) {
      for (const x of [h.x - h.radius, h.x + h.radius]) {
        const y0 = cavityY(c, 'y0', x);
        const y1 = cavityY(c, 'y1', x);
        if (y1 <= h.y - h.radius || y0 >= h.y + h.radius) continue;
        for (const y of [Math.max(y0, h.y - h.radius), Math.min(y1, h.y + h.radius)]) {
          depth = Math.min(depth, c.bottom(surfaceZ(p, x, y)) - HOLE_SLOT_CLEARANCE);
        }
      }
    }
    return depth > HOLE_SLOT_CLEARANCE ? [{ ...h, depth, e }] : [];
  });

  // --- Side dots in the bass wall (iteration 24) ------------------------------------------------------
  const edge = bassEdge(p);
  const inward: Vec3 = [edge.dir.y, -edge.dir.x, 0];
  const edgeAt = (s: number) => ({
    x: edge.origin.x + s * edge.dir.x,
    y: edge.origin.y + s * edge.dir.y,
  });
  const sideHoles = placedSideDots(p).flatMap((d) => {
    const r = d.diameter / 2;
    const e = r + HOLE_MARGIN;
    if (d.z - r < HOLE_SLOT_CLEARANCE || d.z + r > p.thickness - HOLE_SLOT_CLEARANCE) return [];
    const a = edgeAt(d.s - e);
    const b = edgeAt(d.s + e);
    if (a.y <= lineY(start, a.x) || b.y >= lineY(end, b.x)) return [];
    // No cavity at the bass edge within the patch.
    const hit = cavities.some((c) => {
      const y0 = cavityY(c, 'y0', a.x);
      const y1 = cavityY(c, 'y1', a.x);
      return !c.blind && y1 > a.y - 1e-9 && y0 < b.y + 1e-9;
    });
    return hit || !(d.depth > 0) ? [] : [{ ...d, r, a, b }];
  });

  // --- Rows ---------------------------------------------------------------------------------------
  // An open nut slot starts at the head end: its start is no extra break.
  const breaks: Row[] = [start, end];
  for (const c of cavities) breaks.push({ y: c.y0, slope: c.slope }, { y: c.y1, slope: c.slope });
  breaks.sort((a, b) => a.y - b.y);
  breaks.splice(1, breaks[1]!.y === yStart ? 1 : 0);
  const rows: Row[] = [];
  for (let k = 0; k < breaks.length - 1; k++) {
    const a = breaks[k]!;
    const b = breaks[k + 1]!;
    if (b.y - a.y <= 0) throw new Error('Slots overlap or touch the board ends');
    const n = Math.max(1, Math.ceil((b.y - a.y) / maxRowSpacing));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      rows.push({ y: a.y + (b.y - a.y) * t, slope: a.slope + (b.slope - a.slope) * t });
    }
  }
  rows.push(end);
  /** The slope of a row crossing the centreline at y, interpolated between the breaks. */
  const slopeAt = (y: number) => {
    const k = Math.max(0, breaks.findIndex((b, i) => i > 0 && b.y >= y) - 1);
    const a = breaks[k]!;
    const b = breaks[k + 1] ?? a;
    return b.y === a.y ? a.slope : a.slope + ((b.slope - a.slope) * (y - a.y)) / (b.y - a.y);
  };
  /** The row through the point (x, y), its slope interpolated between the breaks. */
  const rowThrough = (x: number, y: number): Row => {
    let yc = y;
    for (let i = 0; i < 20; i++) yc = y - slopeAt(yc) * x;
    return { y: yc, slope: slopeAt(yc) };
  };
  // Each hole's patch is bounded by two rows (unless a row is already there), one patch margin
  // away from the hole's centre, measured across the (slanted) row.
  const ROW_SNAP = 1e-6;
  const addRow = (row: Row) => {
    if (!rows.some((r) => Math.abs(r.y - row.y) < ROW_SNAP)) rows.push(row);
    return row.y;
  };
  const holeRows = holes.map((h) => {
    const k = Math.hypot(1, slopeAt(h.y));
    return [addRow(rowThrough(h.x, h.y - h.e * k)), addRow(rowThrough(h.x, h.y + h.e * k))];
  });
  const sideRows = sideHoles.map((h) => [
    addRow(rowThrough(h.a.x, h.a.y)),
    addRow(rowThrough(h.b.x, h.b.y)),
  ]);
  rows.sort((a, b) => a.y - b.y);
  const rowIndex = (y: number) => rows.findIndex((r) => Math.abs(r.y - y) < ROW_SNAP);

  // Cavity per row cell (cell j lies between rows[j] and rows[j+1]); the nut slot spans several.
  const slotOfRow: (Cavity | undefined)[] = new Array(rows.length - 1);
  for (const c of cavities) {
    const j0 = rows.findIndex((r) => r.y === c.y0);
    const j1 = rows.findIndex((r) => r.y === c.y1);
    if (j0 < 0 || j1 <= j0) throw new Error('Slot rows not found');
    for (let j = j0; j < j1; j++) slotOfRow[j] = c;
  }

  // The edge points of each row, and the grid point at column u.
  const rowEnds = (row: Row) => ({ xb: edgeX(p, row, -1), xt: edgeX(p, row, 1) });
  const pointAt = (row: Row, ends: { xb: number; xt: number }, u: number) => {
    const x = row.slope === 0 ? u * ends.xt : ends.xb + ((u + 1) / 2) * (ends.xt - ends.xb);
    return { x, y: lineY(row, x) };
  };
  /** Column of x on a row. */
  const columnOf = (row: Row, x: number) => {
    const { xb, xt } = rowEnds(row);
    return row.slope === 0 ? x / xt : (2 * (x - xb)) / (xt - xb) - 1;
  };

  // --- Columns (U) ----------------------------------------------------------------------------------
  // Columns closer than COLUMN_SNAP (in u, i.e. well below 1 µm) are merged to avoid sliver triangles;
  // a blind slot end then uses the existing column. The board edges u = ±1 always stay exact.
  const COLUMN_SNAP = 1e-5;
  const blindU = new Map<Cavity, readonly [number, number]>();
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
    // The slot ends on both side rows; the inner one keeps the binding everywhere.
    const sides = [
      { y: c.y0, slope: c.slope },
      { y: c.y1, slope: c.slope },
    ];
    const uMax = Math.min(...sides.map((r) => columnOf(r, c.xMax)));
    const uMin = Math.max(...sides.map((r) => columnOf(r, c.xMin)));
    // Symmetric slots keep symmetric columns.
    const hi = addColumn(uMax);
    const lo = c.slope === 0 ? addColumn(-hi) : addColumn(uMin);
    blindU.set(c, [lo, hi]);
  }
  const holeU = holes.map((h) => {
    const row = rowThrough(h.x, h.y);
    return [addColumn(columnOf(row, h.x - h.e)), addColumn(columnOf(row, h.x + h.e))] as const;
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
      j0: rowIndex(holeRows[k]![0]!),
      j1: rowIndex(holeRows[k]![1]!),
    };
    const overlaps = patches.some(
      (q) => patch.i0 < q.i1 && q.i0 < patch.i1 && patch.j0 < q.j1 && q.j0 < patch.j1,
    );
    if (!overlaps && patch.i0 > 0 && patch.i1 < nu && patch.j0 > 0 && patch.j1 < nv) {
      patches.push(patch);
    }
  });
  const isSlotCell = (i: number, j: number): Cavity | undefined => {
    if (i < 0 || j < 0 || i >= nu || j >= nv) return undefined;
    const s = slotOfRow[j];
    if (!s) return undefined;
    if (!s.blind) return s;
    const [lo, hi] = blindU.get(s)!;
    return U[i]! >= lo - 1e-12 && U[i + 1]! <= hi + 1e-12 ? s : undefined;
  };
  const isSlotCellAt = isSlotCell;
  // Patches of the bass wall, one per side dot: wall cells j0 ≤ j < j1. Dots next to a slot cell or
  // overlapping another patch are dropped.
  const sidePatches: { hole: (typeof sideHoles)[number]; j0: number; j1: number }[] = [];
  sideHoles.forEach((hole, k) => {
    const j0 = rowIndex(sideRows[k]![0]!);
    const j1 = rowIndex(sideRows[k]![1]!);
    if (j0 < 1 || j1 > nv - 1 || j1 <= j0) return;
    for (let j = j0 - 1; j <= j1; j++) if (isSlotCellAt(0, j)) return;
    if (sidePatches.some((q) => j0 < q.j1 && q.j0 < j1)) return;
    sidePatches.push({ hole, j0, j1 });
  });
  const inSidePatch = (j: number) => sidePatches.some((q) => j >= q.j0 && j < q.j1);
  const patchOfCell = (i: number, j: number) =>
    patches.find((q) => i >= q.i0 && i < q.i1 && j >= q.j0 && j < q.j1);
  const insidePatch = (i: number, j: number) =>
    patches.some((q) => i > q.i0 && i < q.i1 && j > q.j0 && j < q.j1);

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
    const row = rows[j]!;
    const ends = rowEnds(row);
    for (let i = 0; i <= nu; i++) {
      const { x, y } = pointAt(row, ends, U[i]!);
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
    if (!inSidePatch(j)) {
      sideStrip(gridIndex(0, j), gridIndex(0, j + 1), !!isSlotCell(0, j), [-1, 0, 0]);
    }
    sideStrip(gridIndex(nu, j), gridIndex(nu, j + 1), !!isSlotCell(nu - 1, j), [1, 0, 0]);
  }
  for (let i = 0; i < nu; i++) {
    sideStrip(gridIndex(i, 0), gridIndex(i + 1, 0), !!isSlotCell(i, 0), [0, -1, 0]);
    sideStrip(gridIndex(i, nv), gridIndex(i + 1, nv), !!isSlotCell(i, nv - 1), [0, 1, 0]);
  }

  // Side dots: the wall patch as an annulus around the hole, the hole's wall and its floor.
  const outwardWall: Vec3 = [-inward[0], -inward[1], 0];
  /** Position of a vertex in the plane of the bass wall: along the edge and up. */
  const wallUV = (k: number) => {
    const [x, y, z] = vtx(k);
    return [(x - edge.origin.x) * edge.dir.x + (y - edge.origin.y) * edge.dir.y, z] as const;
  };
  for (const { hole, j0, j1 } of sidePatches) {
    // Patch boundary, counter-clockwise in the wall plane (along the edge to the right, up).
    const boundary: number[] = [];
    for (let j = j0; j <= j1; j++) boundary.push(D[gridIndex(0, j)]!);
    for (let j = j1; j >= j0; j--) boundary.push(T[gridIndex(0, j)]!);
    const mouth: number[] = [];
    const floor: number[] = [];
    for (let k = 0; k < HOLE_SEGMENTS; k++) {
      const a = -Math.PI + (2 * Math.PI * k) / HOLE_SEGMENTS;
      const q = edgeAt(hole.s + hole.r * Math.cos(a));
      const z = hole.z + hole.r * Math.sin(a);
      mouth.push(addVertex([q.x, q.y, z]));
      floor.push(addVertex([q.x + hole.depth * inward[0], q.y + hole.depth * inward[1], z]));
    }
    const c = edgeAt(hole.s);
    const centre = addVertex([c.x + hole.depth * inward[0], c.y + hole.depth * inward[1], hole.z]);
    const angle = (k: number) => {
      const [u, v] = wallUV(k);
      return Math.atan2(v - hole.z, u - hole.s);
    };
    const start = boundary.reduce(
      (best, k, n) =>
        Math.abs(angle(k) + Math.PI) < Math.abs(angle(boundary[best]!) + Math.PI) ? n : best,
      0,
    );
    const outer = [...boundary.slice(start), ...boundary.slice(0, start)];
    const dist = (u: number, v: number) => {
      const [au, av] = wallUV(u);
      const [bu, bv] = wallUV(v);
      return Math.hypot(au - bu, av - bv);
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
        tri(oa, outer[(a + 1) % outer.length]!, mb, outwardWall);
        a++;
      } else {
        tri(oa, mb, mouth[(b + 1) % mouth.length]!, outwardWall);
        b++;
      }
    }
    const first = idx.length;
    for (let k = 0; k < HOLE_SEGMENTS; k++) {
      const n = (k + 1) % HOLE_SEGMENTS;
      const [mx, my, mz] = vtx(mouth[k]!);
      const [nx, ny, nz] = vtx(mouth[n]!);
      const towardAxis: Vec3 = [c.x - (mx + nx) / 2, c.y - (my + ny) / 2, hole.z - (mz + nz) / 2];
      quad(mouth[k]!, mouth[n]!, floor[n]!, floor[k]!, towardAxis);
      tri(floor[k]!, floor[n]!, centre, outwardWall);
    }
    holeIdx.push(...idx.slice(first));
  }

  return {
    positions: Float64Array.from(pos),
    indices: Uint32Array.from(idx),
    ...(holeIdx.length > 0 && { holeIndices: Uint32Array.from(holeIdx) }),
  };
}
