import { boardToMachine, CAM_CONFIG, type CamConfig } from '../../config/cam';
import { boardPins } from '../pins';
import { jigOutline, jigToMachine } from '../cam/jig';
import type { FretboardGeometry } from '../fretboard';
import type { PlacedSideDot } from '../sideDots';
import { slotCorners, slotY } from '../geometry/slots';
import { formatLength, fromMm, type LengthUnit } from '../units';
import { DxfWriter, type DxfPoint } from './dxfWriter';

/** DXF layer names, shared with CAM documentation. */
export const DXF_LAYERS = {
  outline: 'OUTLINE',
  slots: 'SLOTS',
  nutSlot: 'NUT_SLOT',
  slotCenterlines: 'SLOT_CENTERLINES',
  fretPositions: 'FRET_POSITIONS',
  centerline: 'CENTERLINE',
  strings: 'STRINGS',
  labels: 'LABELS',
  dimensions: 'DIMENSIONS',
  pins: 'PINS',
  sideDots: 'SIDE_DOTS',
} as const;

/**
 * The reference elements to include (the top view's display switches, iterations 15 and 18):
 * strings, centerline, fret numbers (LABELS) and the three groups of measures (DIMENSIONS). The
 * board itself is always included.
 */
export interface DxfReferences {
  strings: boolean;
  centerline: boolean;
  fretNumbers: boolean;
  /** Board length and the widths at the nut, the 12th fret and the board end. */
  measuresOverview: boolean;
  /** The distance of each fret to the nut (the scale origin). */
  measuresFromNut: boolean;
  /** The spacing between neighbouring frets. */
  measuresSpacing: boolean;
}

export const ALL_REFERENCES: DxfReferences = {
  strings: true,
  centerline: true,
  fretNumbers: true,
  measuresOverview: true,
  measuresFromNut: true,
  measuresSpacing: true,
};

const LABEL_HEIGHT_MM = 2.5;

/**
 * 2D top view of the fretboard as DXF in board coordinates (X = width, Y = length from the nut, origin on
 * the centerline at the nut, i.e. the scale origin: the zero fret or the nut's front face), in the
 * requested unit:
 * - OUTLINE: closed board outline (from the head end, before y = 0 with a zero fret or nut slot)
 * - SLOTS: closed slot rectangles (fret slots or fret lines, the zero-fret slot included)
 * - NUT_SLOT: the nut slot as a closed outline (iteration 16)
 * - SLOT_CENTERLINES: one line per slot along its center
 * - FRET_POSITIONS: fret lines on a plain fretless board (reference only, nothing to cut)
 * - CENTERLINE, STRINGS: reference lines (all strings, iteration 15)
 * - LABELS: fret numbers next to the bass edge
 * - DIMENSIONS: board length and the widths at the nut, the 12th fret and the board end, as lines and
 *   text; the distance of each fret to the nut (treble side) and the fret spacing (bass side); on a
 *   fanned board both values on both sides, along each edge (iteration 22)
 * - PINS: the index pin holes of the job (iteration 19; none without pins)
 * - SIDE_DOTS: the side dot holes in the bass edge, seen from above: a rectangle of diameter ×
 *   depth per dot (iteration 24; none without side dots)
 * The reference layers are filled only for the elements switched on in `refs`.
 */
export function fretboardToDxf(
  g: FretboardGeometry,
  unit: LengthUnit,
  config: CamConfig = CAM_CONFIG,
  refs: DxfReferences = ALL_REFERENCES,
): string {
  const c = (p: DxfPoint): DxfPoint => ({ x: fromMm(p.x, unit), y: fromMm(p.y, unit) });
  const L = DXF_LAYERS;
  const w = new DxfWriter(unit)
    .addLayer(L.outline, 7)
    .addLayer(L.slots, 1)
    .addLayer(L.nutSlot, 30)
    .addLayer(L.slotCenterlines, 6)
    .addLayer(L.fretPositions, 3)
    .addLayer(L.centerline, 5)
    .addLayer(L.strings, 8)
    .addLayer(L.labels, 2)
    .addLayer(L.dimensions, 3)
    .addLayer(L.pins, 4)
    .addLayer(L.sideDots, 140);

  w.polyline(L.outline, g.outline.map(c), true);

  for (const s of g.slots) {
    // Slanted on a fanned board (iteration 22): a parallelogram along the slot's centre line.
    w.polyline(L.slots, slotCorners(s).map(c), true);
    w.line(
      L.slotCenterlines,
      c({ x: s.xMin, y: slotY(s, s.xMin) }),
      c({ x: s.xMax, y: slotY(s, s.xMax) }),
    );
  }
  if (g.nutSlot) w.polyline(L.nutSlot, g.nutSlot.corners.map(c), true);
  if (g.slots.length === 0) {
    for (const f of g.frets) w.line(L.fretPositions, c(f.line.a), c(f.line.b));
  }

  if (refs.centerline) w.line(L.centerline, c({ x: 0, y: g.start }), c({ x: 0, y: g.end }));
  if (refs.strings) for (const s of g.strings) w.line(L.strings, c(s.line.a), c(s.line.b));
  if (refs.measuresOverview) dimensions(w, g, unit, c);
  if (refs.measuresFromNut || refs.measuresSpacing) fretDimensions(w, g, unit, c, refs);
  for (const f of refs.fretNumbers ? g.frets : []) {
    w.text(
      L.labels,
      c({ x: f.line.a.x - 2 * LABEL_HEIGHT_MM, y: f.y }),
      fromMm(LABEL_HEIGHT_MM, unit),
      String(f.number),
    );
  }
  // Index pin holes in the glue face (fixture positions, §8.3), e.g. to drill matching holes in
  // the neck. The pattern is symmetric about the centerline, so it is the same seen from the back.
  const pins = boardPins(g, config);
  const diameter = pins.diameter;
  for (const pin of pins.positions) {
    w.circle(L.pins, c(pin), fromMm(diameter / 2, unit));
  }
  for (const d of g.sideDots) w.polyline(L.sideDots, sideDotRect(d).map(c), true);
  return w.toString();
}

/** Length below the bass edge and the widths at both ends, as in the top view. */
function dimensions(
  w: DxfWriter,
  g: FretboardGeometry,
  unit: LengthUnit,
  c: (p: DxfPoint) => DxfPoint,
) {
  const L = DXF_LAYERS.dimensions;
  const h = fromMm(LABEL_HEIGHT_MM, unit);
  const hwMax = Math.max(g.stations.nut.width, g.stations.end.width) / 2;
  const x = -hwMax - 6 * LABEL_HEIGHT_MM;
  w.line(L, c({ x, y: g.start }), c({ x, y: g.end }));
  for (const y of [g.start, g.end]) w.line(L, c({ x: x - 1.5, y }), c({ x: x + 1.5, y }));
  const mid = (g.start + g.end) / 2;
  w.text(L, c({ x: x - LABEL_HEIGHT_MM, y: mid }), h, formatLength(g.length, unit), 90);
  for (const [station, y] of [
    [g.stations.nut, g.start - 2 * LABEL_HEIGHT_MM],
    [g.stations.twelfth, g.stations.twelfth.y],
    [g.stations.end, g.end + 3 * LABEL_HEIGHT_MM],
  ] as const) {
    w.line(L, c({ x: -station.width / 2, y }), c({ x: station.width / 2, y }));
    w.text(L, c({ x: 0, y: y - 1.5 * LABEL_HEIGHT_MM }), h, formatLength(station.width, unit));
  }
}

/**
 * Per fret (iteration 18): the distance to the nut beside the treble edge, at the fret, and the
 * spacing to the previous fret beyond the length dimension on the bass side, between the frets.
 * On a fanned board (iteration 22) both edges get both values, measured along that edge: the spacing
 * beside the edge, the distance to the nut beyond it.
 */
function fretDimensions(
  w: DxfWriter,
  g: FretboardGeometry,
  unit: LengthUnit,
  c: (p: DxfPoint) => DxfPoint,
  refs: DxfReferences,
) {
  const L = DXF_LAYERS.dimensions;
  const h = fromMm(LABEL_HEIGHT_MM, unit);
  const hwMax = Math.max(g.stations.nut.width, g.stations.end.width) / 2;
  if (g.fanned) {
    for (const marks of [g.edgeMarks.bass, g.edgeMarks.treble]) {
      // Beyond each edge: the spacing beside it, the distance to the nut further out.
      const bass = marks === g.edgeMarks.bass;
      const spacingX = bass ? -hwMax - 8 * LABEL_HEIGHT_MM : hwMax + 2 * LABEL_HEIGHT_MM;
      const fromNutX = bass ? -hwMax - 16 * LABEL_HEIGHT_MM : hwMax + 9 * LABEL_HEIGHT_MM;
      marks.slice(1).forEach((m, i) => {
        const prev = marks[i]!;
        if (refs.measuresSpacing) {
          const y = (prev.y + m.y) / 2 - LABEL_HEIGHT_MM / 2;
          w.text(L, c({ x: spacingX, y }), h, formatLength(m.fromPrevious, unit));
        }
        if (refs.measuresFromNut) {
          const y = m.y - LABEL_HEIGHT_MM / 2;
          w.text(L, c({ x: fromNutX, y }), h, formatLength(m.fromNut, unit));
        }
      });
    }
    return;
  }
  g.frets.forEach((f, i) => {
    const prev = i === 0 ? 0 : g.frets[i - 1]!.y;
    if (refs.measuresFromNut) {
      w.text(
        L,
        c({ x: hwMax + 2 * LABEL_HEIGHT_MM, y: f.y - LABEL_HEIGHT_MM / 2 }),
        h,
        formatLength(f.y, unit),
      );
    }
    if (refs.measuresSpacing) {
      const y = (prev + f.y) / 2 - LABEL_HEIGHT_MM / 2;
      w.text(L, c({ x: -hwMax - 14 * LABEL_HEIGHT_MM, y }), h, formatLength(f.y - prev, unit));
    }
  });
}

/** Layers of the fixture drilling drawing (iteration 19). */
/**
 * A side dot seen from above (iteration 24): the rectangle of its hole, from the bass edge inward
 * (perpendicular to the edge) by its depth, its diameter wide along the edge.
 */
export function sideDotRect(d: PlacedSideDot): DxfPoint[] {
  const r = d.diameter / 2;
  const at = (along: number, deep: number) => ({
    x: d.x + along * d.along.x + deep * d.inward.x,
    y: d.y + along * d.along.y + deep * d.inward.y,
  });
  return [at(-r, 0), at(r, 0), at(r, d.depth), at(-r, d.depth)];
}

export const FIXTURE_DXF_LAYERS = {
  fixture: 'FIXTURE',
  holes: 'PIN_HOLES',
  centerline: 'CENTERLINE',
  labels: 'LABELS',
} as const;

/**
 * The index pin holes the fixture needs (iteration 19), in machine coordinates (the fixture's
 * corner is X0 Y0): the fixture outline, the centerline, a cross at the nut point and each hole as
 * a circle with its coordinates. The holes are where the pins stand for the frontside, after the
 * flip; the user drills them into the fixture. Empty of holes without pins.
 */
export function fixturePinsToDxf(
  g: FretboardGeometry,
  unit: LengthUnit,
  config: CamConfig,
): string {
  const L = FIXTURE_DXF_LAYERS;
  const c = (p: DxfPoint): DxfPoint => ({ x: fromMm(p.x, unit), y: fromMm(p.y, unit) });
  const { sizeX, sizeY, nut } = config.fixture;
  const h = fromMm(LABEL_HEIGHT_MM, unit);
  const w = new DxfWriter(unit)
    .addLayer(L.fixture, 7)
    .addLayer(L.holes, 1)
    .addLayer(L.centerline, 5)
    .addLayer(L.labels, 2);
  w.polyline(
    L.fixture,
    [
      { x: 0, y: 0 },
      { x: sizeX, y: 0 },
      { x: sizeX, y: sizeY },
      { x: 0, y: sizeY },
    ].map(c),
    true,
  );
  w.line(L.centerline, c({ x: nut.x, y: 0 }), c({ x: nut.x, y: sizeY }));
  w.line(L.centerline, c({ x: nut.x - 5, y: nut.y }), c({ x: nut.x + 5, y: nut.y }));
  const num = (v: number) => fromMm(v, unit).toFixed(unit === 'mm' ? 2 : 3);
  const pins = boardPins(g, config);
  for (const pin of pins.positions) {
    const m = boardToMachine({ ...pin, z: 0 }, 'front', 0, config);
    w.circle(L.holes, c(m), fromMm(pins.diameter / 2, unit));
    w.text(
      L.labels,
      c({ x: m.x + pins.diameter, y: m.y - LABEL_HEIGHT_MM / 2 }),
      h,
      `X${num(m.x)} Y${num(m.y)}`,
    );
  }
  return w.toString();
}

/** Layers of the drilling jig DXF (iteration 23). */
export const JIG_DXF_LAYERS = { outline: 'JIG_OUTLINE', holes: 'JIG_HOLES' } as const;

/**
 * The glue-up drilling jig (iteration 23) as DXF, in the coordinates of its G-code program: X =
 * board x (treble toward +X), Y = −board y (the body end toward −Y), origin on the centerline at
 * the nut. JIG_OUTLINE: the board outline from the nut to the body end; JIG_HOLES: the index pin
 * holes. Seen from above when the jig lies on the neck like the board.
 */
export function jigToDxf(g: FretboardGeometry, unit: LengthUnit, config: CamConfig): string {
  const L = JIG_DXF_LAYERS;
  const c = (p: DxfPoint): DxfPoint => ({ x: fromMm(p.x, unit), y: fromMm(p.y, unit) });
  const w = new DxfWriter(unit).addLayer(L.outline, 7).addLayer(L.holes, 1);
  w.polyline(L.outline, jigOutline(g).map(jigToMachine).map(c), true);
  const pins = boardPins(g, config);
  for (const pin of pins.positions) {
    w.circle(L.holes, c(jigToMachine(pin)), fromMm(pins.diameter / 2, unit));
  }
  return w.toString();
}
