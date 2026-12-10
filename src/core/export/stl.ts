import type { TriangleMesh } from '../mesh/types';
import { fromMm, type LengthUnit } from '../units';

/**
 * Binary STL: 80-byte header, uint32 triangle count, then per triangle the unit normal and three
 * vertices (float32, little endian) and a uint16 attribute. STL has no unit; coordinates are written in
 * the requested unit and the unit is noted in the header.
 */
export function meshToBinaryStl(
  mesh: TriangleMesh,
  unit: LengthUnit,
  name = 'fretboard',
): Uint8Array<ArrayBuffer> {
  const count = mesh.indices.length / 3;
  const buffer = new ArrayBuffer(84 + 50 * count);
  const view = new DataView(buffer);
  const header = `${name} (${unit}) - Fretboard Designer`.slice(0, 80);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i) & 0x7f);
  view.setUint32(80, count, true);

  const p = mesh.positions;
  let off = 84;
  for (let t = 0; t < count; t++) {
    const vertex = (k: number): [number, number, number] => {
      const i = 3 * mesh.indices[3 * t + k]!;
      return [fromMm(p[i]!, unit), fromMm(p[i + 1]!, unit), fromMm(p[i + 2]!, unit)];
    };
    const [a, b, c] = [vertex(0), vertex(1), vertex(2)];
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [
      e1[1]! * e2[2]! - e1[2]! * e2[1]!,
      e1[2]! * e2[0]! - e1[0]! * e2[2]!,
      e1[0]! * e2[1]! - e1[1]! * e2[0]!,
    ];
    const len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    for (const value of [...n.map((x) => x / len), ...a, ...b, ...c]) {
      view.setFloat32(off, value, true);
      off += 4;
    }
    view.setUint16(off, 0, true);
    off += 2;
  }
  return new Uint8Array(buffer);
}
