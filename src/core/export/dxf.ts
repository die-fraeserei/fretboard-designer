import { CAM_CONFIG, indexPinsOnBoard, type CamConfig } from '../../config/cam';
import type { FretboardGeometry } from '../fretboard';
import { fromMm, type LengthUnit } from '../units';
import { DxfWriter, type DxfPoint } from './dxfWriter';

/** DXF layer names, shared with CAM documentation. */
export const DXF_LAYERS = {
  outline: 'OUTLINE',
  slots: 'SLOTS',
  slotCenterlines: 'SLOT_CENTERLINES',
  fretPositions: 'FRET_POSITIONS',
  centerline: 'CENTERLINE',
  strings: 'STRINGS',
  labels: 'LABELS',
  pins: 'PINS',
} as const;

const LABEL_HEIGHT_MM = 2.5;

/**
 * 2D top view of the fretboard as DXF in board coordinates (X = width, Y = length from the nut, origin on
 * the centerline at the nut), in the requested unit:
 * - OUTLINE: closed board outline
 * - SLOTS: closed slot rectangles (fret slots or fret lines)
 * - SLOT_CENTERLINES: one line per slot along its center
 * - FRET_POSITIONS: fret lines on a plain fretless board (reference only, nothing to cut)
 * - CENTERLINE, STRINGS: reference lines
 * - LABELS: fret numbers next to the bass edge
 */
export function fretboardToDxf(
  g: FretboardGeometry,
  unit: LengthUnit,
  config: CamConfig = CAM_CONFIG,
): string {
  const c = (p: DxfPoint): DxfPoint => ({ x: fromMm(p.x, unit), y: fromMm(p.y, unit) });
  const L = DXF_LAYERS;
  const w = new DxfWriter(unit)
    .addLayer(L.outline, 7)
    .addLayer(L.slots, 1)
    .addLayer(L.slotCenterlines, 6)
    .addLayer(L.fretPositions, 3)
    .addLayer(L.centerline, 5)
    .addLayer(L.strings, 8)
    .addLayer(L.labels, 2)
    .addLayer(L.pins, 4);

  w.polyline(L.outline, g.outline.map(c), true);

  for (const s of g.slots) {
    const [y0, y1] = [s.y - s.width / 2, s.y + s.width / 2];
    w.polyline(
      L.slots,
      [
        { x: s.xMin, y: y0 },
        { x: s.xMax, y: y0 },
        { x: s.xMax, y: y1 },
        { x: s.xMin, y: y1 },
      ].map(c),
      true,
    );
    w.line(L.slotCenterlines, c({ x: s.xMin, y: s.y }), c({ x: s.xMax, y: s.y }));
  }
  if (g.slots.length === 0) {
    for (const f of g.frets) w.line(L.fretPositions, c(f.line.a), c(f.line.b));
  }

  w.line(L.centerline, c({ x: 0, y: 0 }), c({ x: 0, y: g.length }));
  for (const s of [g.strings.bass, g.strings.treble]) w.line(L.strings, c(s.a), c(s.b));
  for (const f of g.frets) {
    w.text(
      L.labels,
      c({ x: f.line.a.x - 2 * LABEL_HEIGHT_MM, y: f.y }),
      fromMm(LABEL_HEIGHT_MM, unit),
      String(f.number),
    );
  }
  // Index pin holes in the glue face (fixture positions, §8.3), e.g. to drill matching holes in
  // the neck. The pattern is symmetric about the centerline, so it is the same seen from the back.
  const { diameter } = config.fixture.indexPins;
  for (const pin of indexPinsOnBoard(config)) {
    w.circle(L.pins, c(pin), fromMm(diameter / 2, unit));
  }
  return w.toString();
}
