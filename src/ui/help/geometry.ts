/** Size of the help illustrations (viewBox). */
export const W = 300;
export const H = 150;

/** Fret position for a drawn scale length `L` (px) and a nut at `x0`. */
export const fretX = (x0: number, L: number, n: number) => x0 + L - L / Math.pow(2, n / 12);

export interface SectionProps {
  cx?: number;
  hw?: number;
  yb?: number;
  edge?: number;
  R?: number;
}

/** Top of a cross section: radius R (px, Infinity = flat) around cx, edge height `edge` above `yb`. */
export const sectionTop =
  ({ cx = 150, hw = 115, yb = 118, edge = 30, R = 280 }: SectionProps) =>
  (x: number) =>
    Number.isFinite(R)
      ? yb - edge - (Math.sqrt(R * R - (x - cx) ** 2) - Math.sqrt(R * R - hw * hw))
      : yb - edge;

/** Y of string i (0 = top, treble) of n at x, as drawn by TopBoard with these board values. */
export function boardStringY(
  b: { x0: number; x1: number; cy: number; hw0: number; hw1: number },
  i: number,
  n: number,
  x: number,
): number {
  const e0 = b.hw0 * 0.2;
  const e1 = b.hw1 * 0.17;
  const t = (i + 0.5) / n;
  const ya = b.cy - b.hw0 + e0 + t * (2 * b.hw0 - 2 * e0);
  const yEnd = b.cy - b.hw1 + e1 + t * (2 * b.hw1 - 2 * e1);
  return ya + ((yEnd - ya) * (x - b.x0)) / (b.x1 - b.x0);
}
