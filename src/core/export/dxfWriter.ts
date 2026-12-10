/**
 * Minimal DXF writer producing AutoCAD R12 (AC1009) ASCII files: LINE, closed/open POLYLINE and TEXT
 * entities on named layers. R12 is the most widely supported DXF flavour (Fusion 360, LibreCAD, Inkscape,
 * laser and CNC software). Coordinates are written as given; the caller converts units.
 */
export interface DxfPoint {
  x: number;
  y: number;
}

export type DxfUnits = 'mm' | 'in';

interface Layer {
  name: string;
  /** AutoCAD Color Index. */
  color: number;
}

/** `$INSUNITS` codes. */
const INSUNITS: Record<DxfUnits, number> = { in: 1, mm: 4 };

function num(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`Non-finite coordinate: ${v}`);
  const s = v.toFixed(6).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

export class DxfWriter {
  private readonly layers: Layer[] = [];
  private readonly entities: string[] = [];
  private min = { x: Infinity, y: Infinity };
  private max = { x: -Infinity, y: -Infinity };

  constructor(private readonly units: DxfUnits) {}

  addLayer(name: string, color: number): this {
    if (!this.layers.some((l) => l.name === name)) this.layers.push({ name, color });
    return this;
  }

  line(layer: string, a: DxfPoint, b: DxfPoint): this {
    this.extend(a).extend(b);
    this.entities.push(
      pairs(
        [0, 'LINE'],
        [8, layer],
        [10, num(a.x)],
        [20, num(a.y)],
        [30, '0'],
        [11, num(b.x)],
        [21, num(b.y)],
        [31, '0'],
      ),
    );
    return this;
  }

  circle(layer: string, center: DxfPoint, radius: number): this {
    this.extend({ x: center.x - radius, y: center.y - radius });
    this.extend({ x: center.x + radius, y: center.y + radius });
    this.entities.push(
      pairs(
        [0, 'CIRCLE'],
        [8, layer],
        [10, num(center.x)],
        [20, num(center.y)],
        [30, '0'],
        [40, num(radius)],
      ),
    );
    return this;
  }

  polyline(layer: string, points: DxfPoint[], closed: boolean): this {
    const out = [
      pairs(
        [0, 'POLYLINE'],
        [8, layer],
        [66, '1'],
        [70, closed ? '1' : '0'],
        [10, '0'],
        [20, '0'],
        [30, '0'],
      ),
    ];
    for (const p of points) {
      this.extend(p);
      out.push(pairs([0, 'VERTEX'], [8, layer], [10, num(p.x)], [20, num(p.y)], [30, '0']));
    }
    out.push(pairs([0, 'SEQEND'], [8, layer]));
    this.entities.push(out.join('\n'));
    return this;
  }

  /** Text centred (horizontally and vertically) on `at`. */
  text(layer: string, at: DxfPoint, height: number, value: string, rotationDeg = 0): this {
    this.extend(at);
    this.entities.push(
      pairs(
        [0, 'TEXT'],
        [8, layer],
        [10, num(at.x)],
        [20, num(at.y)],
        [30, '0'],
        [40, num(height)],
        [1, value],
        [50, num(rotationDeg)],
        [7, 'STANDARD'],
        [72, '1'],
        [11, num(at.x)],
        [21, num(at.y)],
        [31, '0'],
        [73, '2'],
      ),
    );
    return this;
  }

  toString(): string {
    const header = pairs(
      [0, 'SECTION'],
      [2, 'HEADER'],
      [9, '$ACADVER'],
      [1, 'AC1009'],
      [9, '$INSUNITS'],
      [70, String(INSUNITS[this.units])],
      [9, '$MEASUREMENT'],
      [70, this.units === 'mm' ? '1' : '0'],
      [9, '$EXTMIN'],
      [10, num(this.min.x)],
      [20, num(this.min.y)],
      [30, '0'],
      [9, '$EXTMAX'],
      [10, num(this.max.x)],
      [20, num(this.max.y)],
      [30, '0'],
      [0, 'ENDSEC'],
    );
    const tables = [
      pairs([0, 'SECTION'], [2, 'TABLES']),
      pairs([0, 'TABLE'], [2, 'LTYPE'], [70, '1']),
      pairs(
        [0, 'LTYPE'],
        [2, 'CONTINUOUS'],
        [70, '0'],
        [3, 'Solid line'],
        [72, '65'],
        [73, '0'],
        [40, '0'],
      ),
      pairs([0, 'ENDTAB']),
      // Text style used by all TEXT entities (some importers, e.g. Fusion 360, drop text without it).
      pairs([0, 'TABLE'], [2, 'STYLE'], [70, '1']),
      pairs(
        [0, 'STYLE'],
        [2, 'STANDARD'],
        [70, '0'],
        [40, '0'],
        [41, '1'],
        [50, '0'],
        [71, '0'],
        [42, '2.5'],
        [3, 'txt'],
        [4, ''],
      ),
      pairs([0, 'ENDTAB']),
      pairs([0, 'TABLE'], [2, 'LAYER'], [70, String(this.layers.length)]),
      ...this.layers.map((l) =>
        pairs([0, 'LAYER'], [2, l.name], [70, '0'], [62, String(l.color)], [6, 'CONTINUOUS']),
      ),
      pairs([0, 'ENDTAB']),
      pairs([0, 'ENDSEC']),
    ].join('\n');
    const blocks = pairs([0, 'SECTION'], [2, 'BLOCKS'], [0, 'ENDSEC']);
    const entities = [
      pairs([0, 'SECTION'], [2, 'ENTITIES']),
      ...this.entities,
      pairs([0, 'ENDSEC']),
    ].join('\n');
    return [header, tables, blocks, entities, pairs([0, 'EOF'])].join('\n') + '\n';
  }

  private extend(p: DxfPoint): this {
    this.min = { x: Math.min(this.min.x, p.x), y: Math.min(this.min.y, p.y) };
    this.max = { x: Math.max(this.max.x, p.x), y: Math.max(this.max.y, p.y) };
    return this;
  }
}

/** Formats DXF group code / value pairs, one per line. */
function pairs(...items: [number, string][]): string {
  return items.map(([code, value]) => `${code}\n${value}`).join('\n');
}
