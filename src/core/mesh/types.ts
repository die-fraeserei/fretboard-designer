/** Indexed triangle mesh. `positions` holds x,y,z per vertex (mm); `indices` three vertex indices per triangle, counter-clockwise seen from outside. */
export interface TriangleMesh {
  positions: Float64Array;
  indices: Uint32Array;
}
