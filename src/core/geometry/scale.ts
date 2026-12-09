/** Distance from the nut to fret `n` for equal temperament (12-TET): y_n = L − L / 2^(n/12). */
export function fretDistance(scaleLength: number, n: number): number {
  return scaleLength - scaleLength / 2 ** (n / 12);
}
