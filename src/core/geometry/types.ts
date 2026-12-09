/** 2D point in the board plane (X = width, Y = length), mm. */
export interface Point2 {
  x: number;
  y: number;
}

/** A straight line segment in the board plane. */
export interface Segment2 {
  a: Point2;
  b: Point2;
}
