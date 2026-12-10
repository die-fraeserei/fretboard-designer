import type { Point2 } from '../geometry/types';

/** Signed area; positive for counter-clockwise polygons (seen from +Z). */
export function signedArea(pts: Point2[]): number {
  let a = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    a += p.x * q.y - q.x * p.y;
  });
  return a / 2;
}

export function perimeter(pts: Point2[]): number {
  return pts.reduce((sum, p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    return sum + Math.hypot(q.x - p.x, q.y - p.y);
  }, 0);
}

export function withOrientation(pts: Point2[], clockwise: boolean): Point2[] {
  return signedArea(pts) < 0 === clockwise ? [...pts] : [...pts].reverse();
}

/**
 * Offsets a convex polygon outward by `d` with mitred (sharp) corners. A mitred outside corner
 * is further away from the polygon than `d`, so this never cuts into the part.
 */
export function offsetConvex(pts: Point2[], d: number): Point2[] {
  const ccw = withOrientation(pts, false);
  const n = ccw.length;
  const lines = ccw.map((a, i) => {
    const b = ccw[(i + 1) % n]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = (b.y - a.y) / len;
    const ny = -(b.x - a.x) / len;
    return { p: { x: a.x + nx * d, y: a.y + ny * d }, dx: b.x - a.x, dy: b.y - a.y };
  });
  return lines.map((l1, i) => {
    const l0 = lines[(i - 1 + n) % n]!;
    const den = l0.dx * l1.dy - l0.dy * l1.dx;
    const t = ((l1.p.x - l0.p.x) * l1.dy - (l1.p.y - l0.p.y) * l1.dx) / den;
    return { x: l0.p.x + t * l0.dx, y: l0.p.y + t * l0.dy };
  });
}

/** Distance from a point to the boundary of a polygon. */
export function distanceToBoundary(pt: Point2, pts: Point2[]): number {
  let best = Infinity;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / (dx * dx + dy * dy)),
    );
    best = Math.min(best, Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy)));
  });
  return best;
}

/** Point-in-polygon test (ray casting). */
export function containsPoint(pt: Point2, pts: Point2[]): boolean {
  let inside = false;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  });
  return inside;
}
