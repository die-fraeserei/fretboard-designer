import { describe, expect, it } from 'vitest';
import {
  containsPoint,
  distanceToBoundary,
  offsetConvex,
  perimeter,
  signedArea,
  withOrientation,
} from './polygon';

const square = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
];

describe('polygon helpers', () => {
  it('computes signed area, perimeter and orientation', () => {
    expect(signedArea(square)).toBe(100);
    expect(perimeter(square)).toBe(40);
    expect(signedArea(withOrientation(square, true))).toBe(-100);
    expect(withOrientation(square, false)).toEqual(square);
  });

  it('offsets a convex polygon outward with sharp corners', () => {
    expect(offsetConvex(square, 2)).toEqual([
      { x: -2, y: -2 },
      { x: 12, y: -2 },
      { x: 12, y: 12 },
      { x: -2, y: 12 },
    ]);
    // orientation of the input does not matter
    expect(signedArea(offsetConvex(withOrientation(square, true), 2))).toBe(196);
  });

  it('keeps every offset edge at exactly the offset distance (trapezoid)', () => {
    const trapezoid = [
      { x: -22, y: 0 },
      { x: 22, y: 0 },
      { x: 29, y: 450 },
      { x: -29, y: 450 },
    ];
    const off = offsetConvex(trapezoid, 6);
    off.forEach((a, i) => {
      const b = off[(i + 1) % off.length]!;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      expect(distanceToBoundary(mid, trapezoid)).toBeCloseTo(6, 9);
    });
  });

  it('tests containment', () => {
    expect(containsPoint({ x: 5, y: 5 }, square)).toBe(true);
    expect(containsPoint({ x: 11, y: 5 }, square)).toBe(false);
  });
});
