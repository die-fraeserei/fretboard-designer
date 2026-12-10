import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { paramsFromPreset } from '../presets';
import { buildFretboardMesh } from '../mesh/fretboardMesh';
import { meshVolume } from '../mesh/analysis';
import { meshToBinaryStl } from './stl';

describe('meshToBinaryStl', () => {
  const mesh = buildFretboardMesh(paramsFromPreset('steel', { blindBinding: true }));
  const triangles = mesh.indices.length / 3;

  it('has the binary STL layout: 80-byte header, count, 50 bytes per triangle', () => {
    const stl = meshToBinaryStl(mesh, 'mm', 'fretboard-steel');
    const view = new DataView(stl.buffer);
    expect(stl.byteLength).toBe(84 + 50 * triangles);
    expect(view.getUint32(80, true)).toBe(triangles);
    expect(new TextDecoder().decode(stl.slice(0, 80))).toMatch(/^fretboard-steel \(mm\)/);
  });

  it('round-trips through an independent parser (three.js STLLoader) with the same volume', () => {
    const stl = meshToBinaryStl(mesh, 'mm');
    const geometry = new STLLoader().parse(stl.buffer);
    const pos = geometry.getAttribute('position');
    expect(pos.count).toBe(3 * triangles);
    const positions = Float64Array.from(pos.array as Float32Array);
    const indices = Uint32Array.from({ length: pos.count }, (_, i) => i);
    expect(meshVolume({ positions, indices }) / meshVolume(mesh)).toBeCloseTo(1, 5);
  });

  it('writes unit normals that agree with the triangle winding', () => {
    const stl = meshToBinaryStl(mesh, 'mm');
    const view = new DataView(stl.buffer);
    for (let t = 0; t < triangles; t += 97) {
      const o = 84 + 50 * t;
      const f = (k: number) => view.getFloat32(o + 4 * k, true);
      const n = [f(0), f(1), f(2)];
      const [a, b, c] = [3, 6, 9].map((k) => [f(k), f(k + 1), f(k + 2)]) as [
        number[],
        number[],
        number[],
      ];
      const e1 = a.map((v, i) => b[i]! - v);
      const e2 = a.map((v, i) => c[i]! - v);
      const cross = [
        e1[1]! * e2[2]! - e1[2]! * e2[1]!,
        e1[2]! * e2[0]! - e1[0]! * e2[2]!,
        e1[0]! * e2[1]! - e1[1]! * e2[0]!,
      ];
      expect(Math.hypot(n[0]!, n[1]!, n[2]!)).toBeCloseTo(1, 5);
      expect(cross[0]! * n[0]! + cross[1]! * n[1]! + cross[2]! * n[2]!).toBeGreaterThan(0);
    }
  });

  it('scales coordinates for inches', () => {
    const mm = new DataView(meshToBinaryStl(mesh, 'mm').buffer);
    const inch = new DataView(meshToBinaryStl(mesh, 'in').buffer);
    for (const off of [84 + 12, 84 + 16, 84 + 50 * 10 + 20]) {
      expect(inch.getFloat32(off, true)).toBeCloseTo(mm.getFloat32(off, true) / 25.4, 5);
    }
  });
});
