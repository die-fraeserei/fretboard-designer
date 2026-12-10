import type { TriangleMesh } from './types';

/** Signed volume by the divergence theorem; positive for a closed mesh with outward-facing triangles. */
export function meshVolume(m: TriangleMesh): number {
  const p = m.positions;
  let v = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = 3 * m.indices[t]!;
    const b = 3 * m.indices[t + 1]!;
    const c = 3 * m.indices[t + 2]!;
    v +=
      p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
      p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
      p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v / 6;
}

export interface EdgeReport {
  /** Undirected edges not shared by exactly two triangles (holes or non-manifold edges). */
  badEdges: number;
  /** Directed edges used more than once (inconsistent orientation). */
  flippedEdges: number;
  edges: number;
}

/** Checks that the mesh is closed and consistently oriented. */
export function analyzeEdges(m: TriangleMesh): EdgeReport {
  const undirected = new Map<string, number>();
  const directed = new Set<string>();
  let flippedEdges = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = m.indices[t + k]!;
      const b = m.indices[t + ((k + 1) % 3)]!;
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      undirected.set(key, (undirected.get(key) ?? 0) + 1);
      const dkey = `${a}>${b}`;
      if (directed.has(dkey)) flippedEdges++;
      directed.add(dkey);
    }
  }
  let badEdges = 0;
  for (const count of undirected.values()) if (count !== 2) badEdges++;
  return { badEdges, flippedEdges, edges: undirected.size };
}

/** Smallest triangle area, to detect degenerate triangles. */
export function minTriangleArea(m: TriangleMesh): number {
  const p = m.positions;
  let min = Infinity;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [3 * m.indices[t]!, 3 * m.indices[t + 1]!, 3 * m.indices[t + 2]!];
    const e1 = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const e2 = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const cx = e1[1]! * e2[2]! - e1[2]! * e2[1]!;
    const cy = e1[2]! * e2[0]! - e1[0]! * e2[2]!;
    const cz = e1[0]! * e2[1]! - e1[1]! * e2[0]!;
    min = Math.min(min, Math.hypot(cx, cy, cz) / 2);
  }
  return min;
}

/** Axis-aligned bounding box. */
export function meshBounds(m: TriangleMesh): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, m.positions[i + k]!);
      max[k] = Math.max(max[k]!, m.positions[i + k]!);
    }
  }
  return { min, max };
}
