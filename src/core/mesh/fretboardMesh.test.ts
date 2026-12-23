import fc from 'fast-check';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { validParamsArb } from '../test-utils';
import { boardLength, halfWidthAt } from '../geometry/outline';
import { slots } from '../geometry/slots';
import { maxCrownThickness, surfaceZ } from '../geometry/surface';
import { boardVolume } from '../geometry/volume';
import { analyzeEdges, meshBounds, meshVolume, minTriangleArea } from './analysis';
import { placedSideDots, standardSideDots } from '../sideDots';
import { buildFretboardMesh, type MeshHole } from './fretboardMesh';

function expectClosedAndOriented(p: FretboardParams, holes: MeshHole[] = []) {
  const m = buildFretboardMesh(p, { holes });
  const edges = analyzeEdges(m);
  expect(edges.badEdges).toBe(0);
  expect(edges.flippedEdges).toBe(0);
  // Genus 0 (slots are dents, not holes): V − E + F = 2.
  expect(m.positions.length / 3 - edges.edges + m.indices.length / 3).toBe(2);
  expect(minTriangleArea(m)).toBeGreaterThan(1e-9);
  return m;
}

const variants: [string, FretboardParams][] = [
  ['nylon (flat, through slots)', paramsFromPreset('nylon')],
  ['steel (radius, through slots)', paramsFromPreset('steel')],
  ['steel with blind binding', paramsFromPreset('steel', { blindBinding: true })],
  [
    'compound radius + blind binding',
    paramsFromPreset('steel', { radiusAtNut: 254, radiusAt12: 406.4, blindBinding: true }),
  ],
  ['fretless', paramsFromPreset('nylon', { fretless: true })],
  ['fretless with fret lines', paramsFromPreset('nylon', { fretless: true, fretLines: true })],
  ['steel with a nut slot', paramsFromPreset('steel', { nutSlot: true })],
  [
    'steel with a nut slot and wood before it',
    paramsFromPreset('steel', { nutSlot: true, nutSlotExtension: 3 }),
  ],
  [
    'steel with zero fret (own depth) and nut slot',
    paramsFromPreset('steel', { zeroFret: true, zeroFretSlotDepth: 3, nutSlot: true }),
  ],
  [
    'steel with zero fret and blind binding',
    paramsFromPreset('steel', { zeroFret: true, blindBinding: true }),
  ],
  [
    'nylon with zero fret and nut slot',
    paramsFromPreset('nylon', { zeroFret: true, nutSlot: true }),
  ],
];

describe('buildFretboardMesh', () => {
  it.each(variants)('%s: closed, consistently oriented, no degenerate triangles', (_, p) => {
    expectClosedAndOriented(p);
  });

  it.each(variants)('%s: volume matches the analytic volume', (_, p) => {
    const m = buildFretboardMesh(p);
    const flat = p.radiusAtNut === null;
    // Flat boards are exact up to µm-level blind slot ends; radiused boards are approximated by chords.
    expect(meshVolume(m) / boardVolume(p) - 1).toBeCloseTo(0, flat ? 6 : 3);
  });

  it('converges to the analytic volume with finer width resolution', () => {
    const p = paramsFromPreset('steel');
    const err = (n: number) =>
      Math.abs(meshVolume(buildFretboardMesh(p, { widthSegments: n })) - boardVolume(p));
    expect(err(48)).toBeLessThan(err(12) / 10); // chord error ~ 1/n²
  });

  it('has the expected bounds: edges at T, crown at max thickness, bottom at 0', () => {
    const p = paramsFromPreset('steel');
    const { min, max } = meshBounds(buildFretboardMesh(p));
    const yEnd = boardLength(p);
    expect(min).toEqual([-halfWidthAt(p, yEnd), 0, 0]);
    expect(max[0]).toBeCloseTo(halfWidthAt(p, yEnd), 12);
    expect(max[1]).toBeCloseTo(yEnd, 12);
    expect(max[2]).toBeCloseTo(maxCrownThickness(p), 3);
  });

  it('cuts slots to the configured depth below the local surface', () => {
    const p = paramsFromPreset('steel');
    const m = buildFretboardMesh(p);
    const s = slots(p)[4]!;
    // All vertices strictly inside the slot's Y range at the slot bottom level.
    const bottoms: number[] = [];
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x, y, z] = [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!];
      if (Math.abs(y - s.y) <= s.width / 2 + 1e-9 && z > 0 && z < surfaceZ(p, x, y) - 1e-9) {
        bottoms.push(surfaceZ(p, x, y) - z);
      }
    }
    expect(bottoms.length).toBeGreaterThan(0);
    for (const d of bottoms) expect(d).toBeCloseTo(2.5, 9);
  });

  it('property: random valid boards give closed meshes with the right volume', () => {
    fc.assert(
      fc.property(validParamsArb, (p) => {
        const m = expectClosedAndOriented(p);
        expect(Math.abs(meshVolume(m) / boardVolume(p) - 1)).toBeLessThan(2e-3);
      }),
      { numRuns: 40 },
    );
  });

  describe('index pin holes (iteration 19)', () => {
    /** The default pins, a pair under the crown and a free one near the treble edge. */
    const holes = (depth = 3.5): MeshHole[] => [
      { x: 13, y: 13.65, radius: 3, depth },
      { x: -13, y: 13.65, radius: 3, depth },
      { x: 15.86, y: 356.5, radius: 3, depth },
      { x: -15.86, y: 356.5, radius: 3, depth },
      { x: 4, y: 200, radius: 3, depth: 2 },
    ];
    /** Volume of the 32-gon of a hole (the mesh's approximation of the circle). */
    const holeVolume = (h: MeshHole) => 16 * h.radius ** 2 * Math.sin((2 * Math.PI) / 32) * h.depth;

    it.each(variants)('%s: stays closed and oriented with pin holes', (_, p) => {
      const m = expectClosedAndOriented(p, holes());
      expect(m.holeIndices!.length).toBeGreaterThan(0);
    });

    it('removes the volume of the holes and records their faces', () => {
      const p = paramsFromPreset('nylon');
      const plain = meshVolume(buildFretboardMesh(p));
      const m = buildFretboardMesh(p, { holes: holes() });
      const removed = holes().reduce((sum, h) => sum + holeVolume(h), 0);
      expect(plain - meshVolume(m)).toBeCloseTo(removed, 6);
      // 32 wall quads and a 32-triangle floor per hole.
      expect(m.holeIndices!.length / 3).toBe(holes().length * 96);
      expect(buildFretboardMesh(p).holeIndices).toBeUndefined();
    });

    it('skips holes that do not fit inside the board', () => {
      const p = paramsFromPreset('nylon');
      const m = expectClosedAndOriented(p, [
        { x: 0, y: 1, radius: 3, depth: 3 },
        { x: 40, y: 200, radius: 3, depth: 3 },
      ]);
      expect(meshVolume(m)).toBeCloseTo(meshVolume(buildFretboardMesh(p)), 6);
    });

    it('keeps a hole under a fret slot below the slot bottom', () => {
      // The default rear pins lie under slot 14 on the steel preset; the mesh stays valid.
      const p = paramsFromPreset('steel');
      const m = expectClosedAndOriented(p, holes(4.5));
      const b = meshBounds(m);
      expect(b.min[2]).toBeCloseTo(0, 9);
    });
  });

  describe('side dot holes (iteration 24)', () => {
    const withDots = (p: FretboardParams): FretboardParams => ({
      ...p,
      sideDots: true,
      sideDotFrets: standardSideDots(p),
    });
    const sideVariants: [string, FretboardParams][] = [
      ...variants,
      ['fanned', paramsFromPreset('steel-multiscale')],
      ['zero fret and nut slot', paramsFromPreset('steel', { zeroFret: true, nutSlot: true })],
    ];

    it.each(sideVariants)('%s: stays closed and oriented with side dots', (_, p) => {
      expectClosedAndOriented(withDots(p));
    });

    it('removes the volume of the dots and records their faces', () => {
      // Flat, so the extra rows of the patches do not change the top surface.
      const p = paramsFromPreset('nylon');
      const dotted = withDots(p);
      const dots = placedSideDots(dotted);
      // Frets 3 … 19 of the 19-fret board, two dots at 12.
      expect(dots).toHaveLength(9);
      const removed = dots.reduce(
        (sum, d) => sum + 16 * (d.diameter / 2) ** 2 * Math.sin((2 * Math.PI) / 32) * d.depth,
        0,
      );
      const m = buildFretboardMesh(dotted);
      expect(meshVolume(buildFretboardMesh(p)) - meshVolume(m)).toBeCloseTo(removed, 6);
      expect(m.holeIndices!.length / 3).toBe(dots.length * 96);
      // On the bass edge.
      expect(meshBounds(m).min[0]).toBeCloseTo(-halfWidthAt(p, boardLength(p)), 6);
    });

    it('leaves out a dot that reaches a fret slot', () => {
      const p = withDots(paramsFromPreset('steel'));
      const near = {
        ...p,
        sideDotFrets: [{ ...p.sideDotFrets[0]!, align: 'left' as const, offset: 0.5 }],
      };
      const m = expectClosedAndOriented(near);
      expect(m.holeIndices).toBeUndefined();
    });
  });
});
