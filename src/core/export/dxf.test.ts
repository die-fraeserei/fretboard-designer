import DxfParser, {
  type ICircleEntity,
  type IDxf,
  type ILineEntity,
  type IPolylineEntity,
  type ITextEntity,
} from 'dxf-parser';
import { computeFretboard, type FretboardGeometry } from '../fretboard';
import type { FretboardParams } from '../params';
import { paramsFromPreset } from '../presets';
import { boardToMachine } from '../../config/cam';
import { camConfigFor, defaultJobParams } from '../jobParams';
import type { PinSettings } from '../pins';
import { standardSideDots } from '../sideDots';
import {
  ALL_REFERENCES,
  DXF_LAYERS,
  FIXTURE_DXF_LAYERS,
  fixturePinsToDxf,
  fretboardToDxf,
  JIG_DXF_LAYERS,
  jigToDxf,
} from './dxf';

function geometry(p: FretboardParams): FretboardGeometry {
  const r = computeFretboard(p);
  if (!r.ok) throw new Error('invalid');
  return r.geometry;
}

function parse(text: string): IDxf {
  const dxf = new DxfParser().parseSync(text);
  if (!dxf) throw new Error('unparseable');
  return dxf;
}

const onLayer = <T>(dxf: IDxf, layer: string, type: string) =>
  dxf.entities.filter((e) => e.layer === layer && e.type === type) as T[];

describe('fretboardToDxf', () => {
  const steel = geometry(paramsFromPreset('steel'));

  it('is a well-formed R12 file: code/value pairs, header units, EOF', () => {
    const text = fretboardToDxf(steel, 'mm');
    const lines = text.trimEnd().split('\n');
    expect(lines.length % 2).toBe(0);
    for (let i = 0; i < lines.length; i += 2) expect(lines[i]).toMatch(/^\s*\d+$/);
    expect(lines.slice(-2)).toEqual(['0', 'EOF']);
    const dxf = parse(text);
    expect(dxf.header.$ACADVER).toBe('AC1009');
    expect(dxf.header.$INSUNITS).toBe(4);
    expect(parse(fretboardToDxf(steel, 'in')).header.$INSUNITS).toBe(1);
  });

  it('declares all layers', () => {
    const dxf = parse(fretboardToDxf(steel, 'mm'));
    expect(Object.keys(dxf.tables.layer.layers).sort()).toEqual(Object.values(DXF_LAYERS).sort());
  });

  it('writes the outline as a closed polyline in board coordinates', () => {
    const dxf = parse(fretboardToDxf(steel, 'mm'));
    const [outline] = onLayer<IPolylineEntity>(dxf, DXF_LAYERS.outline, 'POLYLINE');
    expect(outline?.shape).toBe(true);
    expect(outline?.vertices.map((v) => [v.x, v.y])).toEqual(
      steel.outline.map((p) => [expect.closeTo(p.x, 6), expect.closeTo(p.y, 6)]),
    );
  });

  it('writes one closed rectangle and one centerline per slot', () => {
    const g = geometry(paramsFromPreset('steel', { blindBinding: true }));
    const dxf = parse(fretboardToDxf(g, 'mm'));
    const rects = onLayer<IPolylineEntity>(dxf, DXF_LAYERS.slots, 'POLYLINE');
    const centers = onLayer<ILineEntity>(dxf, DXF_LAYERS.slotCenterlines, 'LINE');
    expect(rects).toHaveLength(20);
    expect(centers).toHaveLength(20);
    const s = g.slots[0]!;
    const xs = rects[0]!.vertices.map((v) => v.x);
    const ys = rects[0]!.vertices.map((v) => v.y);
    expect(Math.min(...xs)).toBeCloseTo(s.xMin, 6);
    expect(Math.max(...xs)).toBeCloseTo(s.xMax, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.6, 6);
    expect(centers[0]!.vertices[0]!.y).toBeCloseTo(s.y, 6);
    expect(onLayer(dxf, DXF_LAYERS.fretPositions, 'LINE')).toHaveLength(0);
  });

  it('writes reference lines, all strings, measures and fret number labels', () => {
    const dxf = parse(fretboardToDxf(steel, 'mm'));
    expect(onLayer(dxf, DXF_LAYERS.centerline, 'LINE')).toHaveLength(1);
    expect(onLayer(dxf, DXF_LAYERS.strings, 'LINE')).toHaveLength(6);
    const measures = onLayer<ITextEntity>(dxf, DXF_LAYERS.dimensions, 'TEXT').map((e) => e.text);
    const fromNut = steel.frets.map((f) => `${f.y.toFixed(2)} mm`);
    const spacing = steel.frets.map(
      (f, i) => `${(f.y - (i === 0 ? 0 : steel.frets[i - 1]!.y)).toFixed(2)} mm`,
    );
    expect(measures).toEqual([
      `${steel.length.toFixed(2)} mm`,
      '44.00 mm',
      '54.00 mm',
      `${steel.stations.end.width.toFixed(2)} mm`,
      ...fromNut.flatMap((n, i) => [n, spacing[i]]),
    ]);
    const labels = onLayer<ITextEntity>(dxf, DXF_LAYERS.labels, 'TEXT');
    expect(labels.map((l) => l.text)).toEqual(steel.frets.map((f) => String(f.number)));
  });

  it('writes each group of measures only when it is switched on (iteration 18)', () => {
    const texts = (refs: Partial<typeof ALL_REFERENCES>) =>
      onLayer<ITextEntity>(
        parse(fretboardToDxf(steel, 'mm', undefined, { ...ALL_REFERENCES, ...refs })),
        DXF_LAYERS.dimensions,
        'TEXT',
      ).map((e) => e.text);
    expect(texts({ measuresFromNut: false, measuresSpacing: false })).toHaveLength(4);
    expect(texts({ measuresOverview: false, measuresSpacing: false })).toEqual(
      steel.frets.map((f) => `${f.y.toFixed(2)} mm`),
    );
    expect(texts({ measuresOverview: false, measuresFromNut: false })[11]).toBe('19.18 mm');
  });

  it('writes fret positions (not slots) for a plain fretless board', () => {
    const g = geometry(paramsFromPreset('nylon', { fretless: true }));
    const dxf = parse(fretboardToDxf(g, 'mm'));
    expect(onLayer(dxf, DXF_LAYERS.slots, 'POLYLINE')).toHaveLength(0);
    expect(onLayer(dxf, DXF_LAYERS.fretPositions, 'LINE')).toHaveLength(19);
  });

  it('scales all coordinates for inches', () => {
    const dxf = parse(fretboardToDxf(steel, 'in'));
    const [outline] = onLayer<IPolylineEntity>(dxf, DXF_LAYERS.outline, 'POLYLINE');
    expect(outline!.vertices[1]!.x).toBeCloseTo(22 / 25.4, 6);
    expect(outline!.vertices[2]!.y).toBeCloseTo(steel.length / 25.4, 6);
  });

  it('draws the index pin holes on the PINS layer', () => {
    const dxf = parse(fretboardToDxf(steel, 'mm'));
    const circles = onLayer<ICircleEntity>(dxf, DXF_LAYERS.pins, 'CIRCLE');
    expect(circles).toHaveLength(4);
    expect(circles.map((e) => [e.center.x, e.center.y, e.radius])).toContainEqual([-13, 13.65, 3]);
  });

  it('draws the pins of the selected mode on the PINS layer (iteration 19)', () => {
    const config = (pins: Partial<PinSettings>) => camConfigFor({ ...defaultJobParams(), ...pins });
    const circles = (pins: Partial<PinSettings>) =>
      onLayer<ICircleEntity>(
        parse(fretboardToDxf(steel, 'mm', config(pins))),
        DXF_LAYERS.pins,
        'CIRCLE',
      );
    expect(circles({ pinMode: 'none' })).toHaveLength(0);
    const free = circles({ pinMode: 'free', pinPositions: [{ x: 4, y: 120 }] });
    expect(free.map((e) => [e.center.x, e.center.y, e.radius])).toEqual([[4, 120, 3]]);
  });

  it('writes the fixture hole pattern in fixture coordinates (iteration 19)', () => {
    const config = camConfigFor({
      ...defaultJobParams(),
      pinMode: 'free',
      pinPositions: [
        { x: 4, y: 120 },
        { x: -10, y: 300 },
      ],
    });
    const dxf = parse(fixturePinsToDxf(steel, 'mm', config));
    const holes = onLayer<ICircleEntity>(dxf, FIXTURE_DXF_LAYERS.holes, 'CIRCLE');
    expect(holes).toHaveLength(2);
    const m = boardToMachine({ x: 4, y: 120, z: 0 }, 'front', 0, config);
    expect(holes[0]!.center.x).toBeCloseTo(m.x, 6);
    expect(holes[0]!.center.y).toBeCloseTo(m.y, 6);
    const labels = onLayer<ITextEntity>(dxf, FIXTURE_DXF_LAYERS.labels, 'TEXT');
    expect(labels[0]!.text).toBe(`X${m.x.toFixed(2)} Y${m.y.toFixed(2)}`);
    const frame = onLayer<IPolylineEntity>(dxf, FIXTURE_DXF_LAYERS.fixture, 'POLYLINE');
    expect(frame).toHaveLength(1);
  });

  it('leaves out the reference elements that are switched off in the top view', () => {
    const refs = {
      strings: false,
      centerline: false,
      fretNumbers: false,
      measuresOverview: false,
      measuresFromNut: false,
      measuresSpacing: false,
    };
    const dxf = parse(fretboardToDxf(steel, 'mm', undefined, refs));
    for (const layer of [
      DXF_LAYERS.strings,
      DXF_LAYERS.centerline,
      DXF_LAYERS.labels,
      DXF_LAYERS.dimensions,
    ]) {
      expect(
        dxf.entities.filter((e) => e.layer === layer),
        layer,
      ).toHaveLength(0);
    }
    // The board, the slots and the pins are always there.
    expect(onLayer(dxf, DXF_LAYERS.outline, 'POLYLINE')).toHaveLength(1);
    expect(onLayer(dxf, DXF_LAYERS.slots, 'POLYLINE')).toHaveLength(20);
    expect(onLayer(dxf, DXF_LAYERS.pins, 'CIRCLE')).toHaveLength(4);
  });

  it('writes the nut slot and the zero-fret slot, and measures from the head end', () => {
    const g = geometry(paramsFromPreset('steel', { zeroFret: true, nutSlot: true }));
    const dxf = parse(fretboardToDxf(g, 'mm'));
    const [nut] = onLayer<IPolylineEntity>(dxf, DXF_LAYERS.nutSlot, 'POLYLINE');
    expect(nut!.shape).toBe(true);
    const ys = nut!.vertices.map((v) => v.y);
    expect(Math.min(...ys)).toBeCloseTo(-7.8, 5);
    expect(Math.max(...ys)).toBeCloseTo(-3, 5);
    // The corners lie on the board edges.
    const hw = g.outline[1]!.x;
    // The file has 6 decimals.
    expect(nut!.vertices[1]!.x).toBeCloseTo(hw, 5);
    expect(onLayer<IPolylineEntity>(dxf, DXF_LAYERS.slots, 'POLYLINE')).toHaveLength(21);
    const [center] = onLayer<ILineEntity>(dxf, DXF_LAYERS.centerline, 'LINE');
    expect(center!.vertices[0]!.y).toBeCloseTo(-7.8, 5);
    const texts = onLayer<ITextEntity>(dxf, DXF_LAYERS.dimensions, 'TEXT').map((t) => t.text);
    expect(texts).toContain(`${g.length.toFixed(2)} mm`);
    expect(onLayer(parse(fretboardToDxf(steel, 'mm')), DXF_LAYERS.nutSlot, 'POLYLINE')).toEqual([]);
  });
});

describe('jigToDxf (iteration 23)', () => {
  it('draws the jig outline and the pin holes, nut at the origin, the body toward −Y', () => {
    const g = geometry(paramsFromPreset('steel'));
    const config = camConfigFor({ ...defaultJobParams(), pinMode: 'grid' });
    const dxf = parse(jigToDxf(g, 'mm', config));
    const outline = onLayer<IPolylineEntity>(dxf, JIG_DXF_LAYERS.outline, 'POLYLINE');
    expect(outline).toHaveLength(1);
    const ys = outline[0]!.vertices.map((v) => v.y);
    expect(Math.max(...ys)).toBeCloseTo(0, 6);
    expect(Math.min(...ys)).toBeCloseTo(-g.end, 6);
    const holes = onLayer<ICircleEntity>(dxf, JIG_DXF_LAYERS.holes, 'CIRCLE');
    expect(holes).toHaveLength(4);
    expect(holes[0]!.radius).toBeCloseTo(1.5, 6);
    expect(holes.map((h) => [h.center.x, h.center.y])).toContainEqual([10, -17.255]);
  });
});

describe('side dots in the DXF (iteration 24)', () => {
  it('draws each side dot as a rectangle from the bass edge inward', () => {
    const p = paramsFromPreset('steel');
    const g = geometry({ ...p, sideDots: true, sideDotFrets: standardSideDots(p) });
    const dxf = parse(fretboardToDxf(g, 'mm'));
    const rects = onLayer<IPolylineEntity>(dxf, DXF_LAYERS.sideDots, 'POLYLINE');
    expect(rects).toHaveLength(9);
    const xs = rects[0]!.vertices.map((v) => v.x);
    // From the edge 2.5 mm deep, 2 mm wide along it.
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(2.5, 1);
    expect(
      onLayer(parse(fretboardToDxf(geometry(p), 'mm')), DXF_LAYERS.sideDots, 'POLYLINE'),
    ).toEqual([]);
  });
});
