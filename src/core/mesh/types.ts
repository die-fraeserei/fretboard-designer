/** Indexed triangle mesh. `positions` holds x,y,z per vertex (mm); `indices` three vertex indices per triangle, counter-clockwise seen from outside. */
export interface TriangleMesh {
  positions: Float64Array;
  indices: Uint32Array;
  /** The triangles of the holes' walls and floors (iteration 19), a subset of `indices`. */
  holeIndices?: Uint32Array;
}
