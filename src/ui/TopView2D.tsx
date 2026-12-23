import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useHelpCard } from './help/useHelpCard';
import type { FretboardGeometry } from '../core/fretboard';
import { lineY, type CrossLine } from '../core/geometry/fan';
import { fretMeasures, type EdgeFretMark, type FretMeasures } from '../core/geometry/measures';
import { halfWidthAt } from '../core/geometry/outline';
import { slotCorners } from '../core/geometry/slots';
import type { FretboardParams } from '../core/params';
import { formatLength, formatMeasure, type LengthUnit } from '../core/units';
import { DEFAULT_DISPLAY, type DisplayOptions } from '../state/displayStore';
import type { BoardPins } from '../core/pins';
import { BottomView2D } from './BottomView2D';

interface TopView2DProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
  /** The reference elements to show (display panel, iteration 15). */
  display?: DisplayOptions;
  /** The index pins of the job (iteration 19): with them, the bottom side is drawn below. */
  pins?: BoardPins;
}

/** The fret under the pointer (or with keyboard focus) and where to show its card, in px. */
interface Hover {
  fret: number;
  x: number;
  y: number;
  /** Show the card left of the fret (right half of the view). */
  flip: boolean;
}

/**
 * The layout around the board in screen pixels (iteration 18): the labels keep their size whatever
 * the board length or the window width. The space for every measure is always reserved, so the
 * board does not move when measures are switched on or off.
 */
const PX = {
  left: 40,
  right: 66,
  top: 40,
  /** Baselines below the bass edge: fret numbers, fret spacing, board length. */
  fretNumbers: 15,
  spacing: 32,
  length: 52,
  bottom: 62,
  /** Font sizes. */
  font: 9,
  fretNumberFont: 8,
};
/**
 * A fanned board (iteration 22, mockup variant M-E1) has two rows of measures on both edges: more
 * room above the treble edge, and the board length further below.
 */
const PX_FAN = {
  ...PX,
  top: 96,
  length: 106,
  bottom: 124,
  /** Treble side, beyond the edge: spacing baseline, distances start, tick end, ⊥ label. */
  trebleSpacing: 10,
  trebleFromNut: 26,
  trebleTicks: 62,
  perpendicularLabel: 74,
  /** Bass side, below the fret numbers: tick start, spacing baseline, distances start, tick end. */
  bassTicks: 21,
  bassSpacing: 38,
  bassFromNut: 52,
  bassTicksEnd: 88,
  /** The ⊥ label is larger than the measures. */
  perpendicularFont: 14,
};
const points = (pts: { x: number; y: number }[]) => pts.map((q) => `${q.x},${q.y}`).join(' ');

/** Width of the view before it is measured (and in tests, where nothing is laid out). */
const DEFAULT_WIDTH_PX = 900;

/**
 * Top view (seen from +Z), drawn in board millimetres. The board lies horizontally: nut on the left,
 * board Y → screen right, board X (treble side) → screen up. Board coordinates are mapped into the
 * screen by the group transform, so all geometry is drawn in the same coordinates as the core uses.
 */
export function TopView2D({
  params,
  geometry: g,
  unit,
  display = DEFAULT_DISPLAY,
  pins,
}: TopView2DProps) {
  const { t } = useTranslation();
  const wrapRef = useRef<HTMLDivElement>(null);
  const cardId = useId();
  const [hover, setHover] = useState<Hover | null>(null);
  const [widthPx, setWidthPx] = useState(DEFAULT_WIDTH_PX);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width ?? 0;
      if (w > 0) setWidthPx(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const measures = useMemo(
    () => fretMeasures(params, g.frets, g.slots, g.fanned ? g.edgeMarks : null),
    [params, g],
  );
  const hovered = hover ? measures.find((m) => m.number === hover.fret) : undefined;
  // The zero fret (iteration 16): fret 0 at y = 0. The nut is at its front face, or else against
  // the head end of the board.
  const zero = g.slots.find((s) => s.fret === 0);
  const nutY = g.nutSlot ? g.nutSlot.yEnd : g.start;

  const show = (fret: number) => (e: MouseEvent<SVGElement> | FocusEvent<SVGElement>) => {
    const wrap = wrapRef.current?.getBoundingClientRect();
    const r = e.currentTarget.getBoundingClientRect();
    if (!wrap) return;
    const x = r.left + r.width / 2 - wrap.left;
    setHover({ fret, x, y: r.top - wrap.top, flip: x > wrap.width / 2 });
  };
  const hide = () => setHover(null);
  /**
   * Hit zone of each fret: from halfway to the previous fret (or the nut) to halfway to the next.
   * On a fanned board (iteration 22) the zones are strips between the slanted half-way lines.
   */
  const fretLines: CrossLine[] = g.frets.map((f) => ({ y: f.y, slope: f.slope }));
  const halfway = (a: CrossLine, b: CrossLine): CrossLine => ({
    y: (a.y + b.y) / 2,
    slope: (a.slope + b.slope) / 2,
  });
  const fanZones = fretLines.map((l, i) => {
    const prev = i === 0 ? g.nutLine : fretLines[i - 1]!;
    const next = fretLines[i + 1] ?? {
      y: Math.min(g.endLine.y, l.y + (l.y - prev.y) / 2),
      slope: l.slope,
    };
    return { fret: g.frets[i]!.number, a: halfway(prev, l), b: halfway(l, next) };
  });
  const zones = g.frets.map((f, i) => {
    const prev = i === 0 ? 0 : g.frets[i - 1]!.y;
    const next = g.frets[i + 1]?.y ?? Math.min(g.end, f.y + (f.y - prev) / 2);
    return { fret: f.number, y0: (prev + f.y) / 2, y1: (f.y + next) / 2 };
  });
  if (zero) zones.unshift({ fret: 0, y0: nutY, y1: (g.frets[0]?.y ?? 2 * zero.width) / 2 });
  const hwZone = Math.max(g.stations.nut.width, g.stations.end.width) / 2;
  const hoveredFret =
    hover?.fret === 0
      ? { line: { a: g.edgeMarks.bass[0]!, b: g.edgeMarks.treble[0]! } }
      : hover
        ? g.frets.find((f) => f.number === hover.fret)
        : undefined;
  const hwMax = Math.max(g.stations.nut.width, g.stations.end.width) / 2;
  const x0 = g.start; // screen x of the head end (≤ 0)
  const px = g.fanned ? PX_FAN : PX;
  // Millimetres per screen pixel: the board fills the width between the margins.
  const u = g.length / Math.max(widthPx - PX.left - PX.right, 100);
  const viewBox = [
    x0 - PX.left * u,
    -hwMax - px.top * u,
    g.length + (PX.left + PX.right) * u,
    2 * hwMax + (px.top + px.bottom) * u,
  ].join(' ');
  const outline = points(g.outline);
  const nutSlot = g.nutSlot && points(g.nutSlot.corners);

  return (
    <div className="top-view-wrap" ref={wrapRef}>
      <svg
        className="top-view"
        viewBox={viewBox}
        role="figure"
        aria-label={t('view.topViewLabel')}
        data-testid="top-view"
      >
        {/* Board coordinates: screen x = board y, screen y = −board x. */}
        <g transform="matrix(0,-1,1,0,0,0)">
          <polygon className="board" points={outline} data-testid="board-outline" />
          {nutSlot && <polygon className="nut-slot" points={nutSlot} data-testid="nut-slot" />}
          {display.centerline && (
            <line
              className="centerline"
              data-testid="centerline"
              x1={0}
              y1={g.start}
              x2={0}
              y2={g.end}
            />
          )}
          {g.slots.map((s) =>
            s.slope === 0 ? (
              <rect
                key={s.fret}
                className={`slot ${s.kind}`}
                data-testid="fret-slot"
                x={s.xMin}
                y={s.y - s.width / 2}
                width={s.xMax - s.xMin}
                height={s.width}
              />
            ) : (
              <polygon
                key={s.fret}
                className={`slot ${s.kind}`}
                data-testid="fret-slot"
                points={points(slotCorners(s))}
              />
            ),
          )}
          {g.slots.length === 0 &&
            g.frets.map((f) => (
              <line
                key={f.number}
                className="fret-position"
                x1={f.line.a.x}
                y1={f.line.a.y}
                x2={f.line.b.x}
                y2={f.line.b.y}
              />
            ))}
          {hoveredFret && (
            <line
              className="fret-highlight"
              x1={hoveredFret.line.a.x}
              y1={hoveredFret.line.a.y}
              x2={hoveredFret.line.b.x}
              y2={hoveredFret.line.b.y}
            />
          )}
          {display.strings &&
            g.strings.map(({ number, gauge, line: { a, b } }) => (
              // Drawn at their real diameter (at least 0.35 mm, so thin strings stay visible).
              <line
                key={number}
                className="string"
                data-testid="string"
                strokeWidth={Math.max(gauge, 0.35)}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
              />
            ))}
        </g>

        {/* Annotations in screen coordinates (x = board y, y = −board x), sized in pixels. */}
        <Annotations
          g={g}
          params={params}
          unit={unit}
          display={display}
          u={u}
          hwMax={hwMax}
          zero={zero !== undefined}
          active={hover?.fret ?? null}
        />

        {/* Hover / focus zones of the frets, on top of everything. */}
        <g transform="matrix(0,-1,1,0,0,0)">
          {g.fanned
            ? fanZones.map((z) => (
                <polygon
                  key={z.fret}
                  className="fret-hit"
                  data-testid="fret-hit"
                  points={points([
                    { x: -hwZone, y: lineY(z.a, -hwZone) },
                    { x: hwZone, y: lineY(z.a, hwZone) },
                    { x: hwZone, y: lineY(z.b, hwZone) },
                    { x: -hwZone, y: lineY(z.b, -hwZone) },
                  ])}
                  tabIndex={0}
                  aria-label={t('view.fretLabel', { n: z.fret })}
                  aria-describedby={hover?.fret === z.fret ? cardId : undefined}
                  onMouseEnter={show(z.fret)}
                  onMouseLeave={hide}
                  onFocus={show(z.fret)}
                  onBlur={hide}
                />
              ))
            : zones.map((z) => (
                <rect
                  key={z.fret}
                  className="fret-hit"
                  data-testid="fret-hit"
                  x={-hwZone}
                  y={z.y0}
                  width={2 * hwZone}
                  height={z.y1 - z.y0}
                  tabIndex={0}
                  aria-label={t('view.fretLabel', { n: z.fret })}
                  aria-describedby={hover?.fret === z.fret ? cardId : undefined}
                  onMouseEnter={show(z.fret)}
                  onMouseLeave={hide}
                  onFocus={show(z.fret)}
                  onBlur={hide}
                />
              ))}
        </g>
      </svg>
      {pins && (
        <>
          <div className="view-separator" />
          <BottomView2D
            geometry={g}
            pins={pins}
            unit={unit}
            centerline={display.centerline}
            u={u}
            x={x0 - PX.left * u}
            width={g.length + (PX.left + PX.right) * u}
            hwMax={hwMax}
          />
        </>
      )}
      {hover?.fret === 0 && zero && (
        <ZeroFretCard
          id={cardId}
          depth={zero.depth}
          toNut={-nutY}
          unit={unit}
          style={{ left: hover.x, top: hover.y }}
          flip={hover.flip}
        />
      )}
      {hover && hovered && (
        <FretCard
          id={cardId}
          measures={hovered}
          unit={unit}
          style={{ left: hover.x, top: hover.y }}
          flip={hover.flip}
        />
      )}
    </div>
  );
}

/** The card of the zero fret (iteration 16): its slot depth and the distance to the nut. */
function ZeroFretCard({
  id,
  depth,
  toNut,
  unit,
  style,
  flip,
}: {
  id: string;
  depth: number;
  toNut: number;
  unit: LengthUnit;
  style: { left: number; top: number };
  flip: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      id={id}
      role="tooltip"
      className={flip ? 'fret-card flip' : 'fret-card'}
      style={style}
      data-testid="fret-card"
    >
      <p className="fret-card-title">{t('view.zeroFretLabel')}</p>
      <dl>
        <dt>{t('info.slotDepth')}</dt>
        <dd>{formatLength(depth, unit)}</dd>
        <dt>{t('info.toNut')}</dt>
        <dd>{formatLength(toNut, unit)}</dd>
      </dl>
    </div>
  );
}

function FretCard({
  id,
  measures: m,
  unit,
  style,
  flip,
}: {
  id: string;
  measures: FretMeasures;
  unit: LengthUnit;
  style: { left: number; top: number };
  flip: boolean;
}) {
  const { t } = useTranslation();
  const len = (v: number) => formatLength(v, unit);
  return (
    <div
      id={id}
      role="tooltip"
      className={flip ? 'fret-card flip' : 'fret-card'}
      style={style}
      data-testid="fret-card"
    >
      <p className="fret-card-title">{t('view.fretLabel', { n: m.number })}</p>
      <dl>
        {m.sides ? (
          // Fanned frets (iteration 22): the distances along each edge.
          <>
            <dt>{t('info.fromNutTreble')}</dt>
            <dd>{len(m.sides.treble.fromNut)}</dd>
            <dt>{t('info.fromNutBass')}</dt>
            <dd>{len(m.sides.bass.fromNut)}</dd>
            <dt>{t('info.fromPreviousTreble')}</dt>
            <dd>{len(m.sides.treble.fromPrevious)}</dd>
            <dt>{t('info.fromPreviousBass')}</dt>
            <dd>{len(m.sides.bass.fromPrevious)}</dd>
          </>
        ) : (
          <>
            <dt>{t('info.fromNut')}</dt>
            <dd>{len(m.fromNut)}</dd>
            <dt>{t('info.fromPrevious')}</dt>
            <dd>{len(m.fromPrevious)}</dd>
          </>
        )}
        <dt>{t('geometry.width')}</dt>
        <dd>{len(m.width)}</dd>
        <dt>{t('info.radius')}</dt>
        <dd>{m.radius === null ? t('info.flat') : len(m.radius)}</dd>
        <dt>{t('geometry.crownThickness')}</dt>
        <dd>{len(m.crownThickness)}</dd>
      </dl>
    </div>
  );
}

interface AnnotationsProps {
  g: FretboardGeometry;
  params: FretboardParams;
  unit: LengthUnit;
  display: DisplayOptions;
  /** Millimetres per screen pixel. */
  u: number;
  hwMax: number;
  zero: boolean;
  /** The fret under the pointer: its labels are emphasised. */
  active: number | null;
}

/**
 * Fret numbers and the three groups of measures (iteration 18): quiet grey labels and hairlines,
 * the unit once in the corner. Each group sits in its own reserved row.
 */
function Annotations({ g, params, unit, display, u, hwMax, zero, active }: AnnotationsProps) {
  const { t } = useTranslation();
  const m = (v: number) => formatMeasure(v, unit);
  const font = PX.font * u;
  const hw = (y: number) => halfWidthAt(params, y);
  const row = (px: number) => hwMax + px * u;
  const cls = (fret: number, base: string) => (fret === active ? `${base} active` : base);
  // Fret numbers stand below the bass edge: at the bass fret ends on a fanned board (iteration 22).
  const frets = [
    ...(zero ? [{ number: 0, y: g.edgeMarks.bass[0]!.y }] : []),
    ...g.frets.map((f) => ({ number: f.number, y: g.fanned ? f.line.a.y : f.y })),
  ];
  const spacingRow = row(PX.spacing);
  const lengthRow = row((g.fanned ? PX_FAN : PX).length);
  const twelfth = g.stations.twelfth;
  const x12 = twelfth.y - 7.5 * u;
  const hw12 = twelfth.width / 2;
  const lengthGap = 20 * u;
  const mid = (g.start + g.end) / 2;
  const widthAt = (x: number, y: number, testId: string) => (
    <g data-testid={testId}>
      <path
        className="hair"
        d={`M${x - 2.5 * u},${-hw(y)} h${5 * u} M${x},${-hw(y)} V${-9 * u} M${x},${9 * u} V${hw(y)} M${x - 2.5 * u},${hw(y)} h${5 * u}`}
      />
      <text x={x} y={2.8 * u} fontSize={font} textAnchor="middle">
        {m(2 * hw(y))}
      </text>
    </g>
  );

  return (
    <g className="annotations">
      {display.fretNumbers &&
        frets.map((f) => (
          <text
            key={f.number}
            className={cls(f.number, f.number === 12 ? 'fret-number octave' : 'fret-number')}
            data-testid={f.number === 0 ? 'fret-number-0' : undefined}
            x={f.y}
            y={row(PX.fretNumbers)}
            fontSize={PX.fretNumberFont * u}
            textAnchor="middle"
          >
            {f.number}
          </text>
        ))}

      {g.fanned && (
        <FanMeasures
          g={g}
          params={params}
          unit={unit}
          display={display}
          u={u}
          hwMax={hwMax}
          cls={cls}
        />
      )}

      {!g.fanned && display.measuresFromNut && (
        <g className="measure" data-testid="measures-from-nut">
          {g.frets.map((f) => {
            const x = f.y + 3 * u;
            const y = -hw(f.y) - 9 * u;
            return (
              <text
                key={f.number}
                className={cls(f.number, '')}
                x={x}
                y={y}
                fontSize={font}
                transform={`rotate(-90 ${x} ${y})`}
              >
                {m(f.y)}
              </text>
            );
          })}
        </g>
      )}

      {!g.fanned && display.measuresSpacing && (
        <g className="measure" data-testid="measures-spacing">
          {[{ number: 0, y: 0 }, ...g.frets].map((f) => (
            <line
              key={f.number}
              className="hair"
              x1={f.y}
              y1={spacingRow - 7 * u}
              x2={f.y}
              y2={spacingRow + u}
            />
          ))}
          {g.frets.map((f, i) => {
            const prev = i === 0 ? 0 : g.frets[i - 1]!.y;
            return (
              <text
                key={f.number}
                className={cls(f.number, '')}
                x={(prev + f.y) / 2}
                y={spacingRow}
                fontSize={font}
                textAnchor="middle"
              >
                {m(f.y - prev)}
              </text>
            );
          })}
        </g>
      )}

      {display.measuresOverview && (
        <g className="measure" data-testid="measures-overview">
          {/* Board length: a hairline with a gap for the number. */}
          <path
            className="hair"
            d={`M${g.start},${lengthRow - 3 * u} v${6 * u} M${g.start},${lengthRow} H${mid - lengthGap} M${mid + lengthGap},${lengthRow} H${g.end} M${g.end},${lengthRow - 3 * u} v${6 * u}`}
          />
          <text
            x={mid}
            y={lengthRow + 2.8 * u}
            fontSize={font}
            textAnchor="middle"
            data-testid="dim-length"
          >
            {m(g.length)}
          </text>
          {/* The widths at the nut and the board end (on the centreline when fanned). */}
          {widthAt(g.start - 14 * u, g.fanned ? 0 : g.start, 'dim-width-nut')}
          {widthAt(g.end + 14 * u, g.fanned ? g.stations.end.y : g.end, 'dim-width-end')}
          {/* Width at the 12th fret, on the wood: arrows to both edges and a light label. */}
          <g data-testid="dim-width-12">
            <path
              className="on-wood-line"
              d={`M${x12},${-hw12 + 0.6 * u} V${-14 * u} M${x12},${14 * u} V${hw12 - 0.6 * u}`}
            />
            <path
              className="on-wood-arrow"
              d={`M${x12},${-hw12 + 0.6 * u} l${-1.4 * u},${3.2 * u} h${2.8 * u} Z M${x12},${hw12 - 0.6 * u} l${-1.4 * u},${-3.2 * u} h${2.8 * u} Z`}
            />
            <g transform={`rotate(-90 ${x12} 0)`}>
              <rect
                className="on-wood-label"
                x={x12 - 13 * u}
                y={-8 * u}
                width={26 * u}
                height={11 * u}
                rx={2.5 * u}
              />
              <text className="on-wood" x={x12} y={0.2 * u} fontSize={font} textAnchor="middle">
                {m(twelfth.width)}
              </text>
            </g>
          </g>
          <HeadEndDetail g={g} unit={unit} u={u} hw={hw} active={active} />
        </g>
      )}

      <text
        className="side-label"
        x={g.end + 26 * u}
        y={-hw(g.end) + 5 * u}
        fontSize={PX.fretNumberFont * u}
      >
        {t('view.treble')}
      </text>
      <text
        className="side-label"
        x={g.end + 26 * u}
        y={hw(g.end)}
        fontSize={PX.fretNumberFont * u}
      >
        {t('view.bass')}
      </text>
      <text
        className="unit-note"
        x={g.end + (PX.right - 4) * u}
        y={hwMax + (PX.bottom - 4) * u}
        fontSize={PX.fretNumberFont * u}
        textAnchor="end"
      >
        {unit}
      </text>
    </g>
  );
}

/**
 * The measures of a fanned board (iteration 22, mockup variant M-E1). On both edges, hairline ticks
 * at the fret ends; between them the fret spacing beside the edge and, beyond it, the distance to the
 * nut, both measured along that edge. "Distance to nut" and "Fret spacing" switch their rows on both
 * sides. A dashed hairline outside the board marks the perpendicular fret.
 */
function FanMeasures({
  g,
  params,
  unit,
  display,
  u,
  hwMax,
  cls,
}: {
  g: FretboardGeometry;
  params: FretboardParams;
  unit: LengthUnit;
  display: DisplayOptions;
  u: number;
  hwMax: number;
  cls: (fret: number, base: string) => string;
}) {
  const m = (v: number) => formatMeasure(v, unit);
  const font = PX.font * u;
  const P = PX_FAN;
  if (!display.measuresFromNut && !display.measuresSpacing) return null;
  // Screen y of a row: treble (−1) above the board, bass (+1) below it.
  const row = (side: -1 | 1, px: number) => side * (hwMax + px * u);
  const side = (marks: EdgeFretMark[], s: -1 | 1) => {
    const tick = (q: EdgeFretMark) =>
      s < 0
        ? `M${q.y},${q.x * -1 - 2 * u} V${row(-1, P.trebleTicks)}`
        : `M${q.y},${row(1, P.bassTicks)} V${row(1, P.bassTicksEnd)}`;
    const pairs = marks
      .slice(1)
      .map((q, i) => ({ q, prev: marks[i]!, mid: (marks[i]!.y + q.y) / 2 }));
    return (
      <g data-testid={s < 0 ? 'fan-measures-treble' : 'fan-measures-bass'}>
        <path className="hair" d={marks.map(tick).join(' ')} />
        {display.measuresSpacing && (
          <g className="measure" data-testid="measures-spacing">
            {pairs.map(({ q, mid }) => (
              <text
                key={q.fret}
                className={cls(q.fret, '')}
                x={mid}
                y={s < 0 ? row(-1, P.trebleSpacing) : row(1, P.bassSpacing)}
                fontSize={font}
                textAnchor="middle"
              >
                {m(q.fromPrevious)}
              </text>
            ))}
          </g>
        )}
        {display.measuresFromNut && (
          <g className="measure" data-testid="measures-from-nut">
            {pairs.map(({ q, mid }) => {
              // Rotated, in the gap that ends at the fret: upwards on the treble side, downwards on the bass side.
              const x = mid + 3 * u;
              const y = s < 0 ? row(-1, P.trebleFromNut) : row(1, P.bassFromNut);
              return (
                <text
                  key={q.fret}
                  className={cls(q.fret, '')}
                  x={x}
                  y={y}
                  fontSize={font}
                  textAnchor={s < 0 ? 'start' : 'end'}
                  transform={`rotate(-90 ${x} ${y})`}
                >
                  {m(q.fromNut)}
                </text>
              );
            })}
          </g>
        )}
      </g>
    );
  };
  const k = params.perpendicularFret;
  const yPerp = k === 0 ? 0 : (g.frets[k - 1]?.y ?? 0);
  const hwPerp = halfWidthAt(params, yPerp);
  return (
    <g data-testid="fan-measures">
      {side(g.edgeMarks.treble, -1)}
      {side(g.edgeMarks.bass, 1)}
      <PerpendicularMark
        x={yPerp}
        y={row(-1, P.perpendicularLabel)}
        fontSize={P.perpendicularFont * u}
        k={k}
      >
        <path
          className="perpendicular-line"
          strokeDasharray={`${4 * u} ${3 * u}`}
          d={`M${yPerp},${-hwPerp - 2 * u} V${row(-1, P.trebleTicks)} M${yPerp},${hwPerp + 2 * u} V${row(1, P.bassTicksEnd)}`}
        />
      </PerpendicularMark>
    </g>
  );
}

/**
 * The perpendicular fret marker (iteration 22): the dashed line and "⊥ 7". Hovering or focusing
 * the label shows the help card of the "Perpendicular fret" parameter at once, with the same illustration.
 */
function PerpendicularMark({
  x,
  y,
  fontSize,
  k,
  children,
}: {
  x: number;
  y: number;
  fontSize: number;
  k: number;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const label = t('params.perpendicularFret');
  const { open, triggerProps, card } = useHelpCard<SVGTextElement>('perpendicularFret', label, 0);
  return (
    <g
      className={open ? 'perpendicular is-active' : 'perpendicular'}
      data-testid="perpendicular-fret-mark"
    >
      {children}
      <text
        {...triggerProps}
        className="perpendicular-label"
        data-testid="perpendicular-fret-label"
        role="button"
        tabIndex={0}
        aria-label={t('help.button', { label })}
        x={x}
        y={y}
        fontSize={fontSize}
        textAnchor="middle"
      >
        {t('view.perpendicular', { n: k })}
      </text>
      {card}
    </g>
  );
}

/** The parts of the head end, from the board start to the zero fret (iteration 20). */
type HeadPart = 'ext' | 'slot' | 'zero';

/**
 * The measures at the head end (iteration 20, mockup variant B): the wood before the nut slot, the
 * nut slot and the zero fret to nut distance are only a few pixels wide at true scale. A small
 * magnified detail in the free corner above the head end shows them as a dimension chain; a dashed
 * hairline links it to the board. Drawn only with a zero fret or a nut slot.
 */
function HeadEndDetail({
  g,
  unit,
  u,
  hw,
  active,
}: {
  g: FretboardGeometry;
  unit: LengthUnit;
  u: number;
  hw: (y: number) => number;
  active: number | null;
}) {
  const zero = g.slots.some((s) => s.fret === 0);
  if (!zero && !g.nutSlot) return null;
  // The boundaries along the centreline and the part each segment measures. On a fanned board the
  // head end is slanted (iteration 22): it starts at its centreline crossing, and the distances
  // are shown across the nut (the centreline crossings are further apart by `stretch`).
  const start = g.startLine.y;
  const stretch = Math.hypot(1, g.nutLine.slope);
  const ticks: { y: number; part?: HeadPart }[] = [{ y: start }];
  if (g.nutSlot) {
    if (g.nutSlot.yStart > start + 1e-9) ticks.push({ y: g.nutSlot.yStart, part: 'ext' });
    ticks.push({ y: g.nutSlot.yEnd, part: 'slot' });
  }
  if (zero) ticks.push({ y: 0, part: 'zero' });
  const last = ticks[ticks.length - 1]!.y;
  const pad = 1.5;
  // Pixels per millimetre: at most 7, and the detail ends before the first fret's measure.
  const firstFret = g.frets[0]?.y ?? last + 30;
  const leftPx = PX.left - 6;
  const availablePx = leftPx + (firstFret - start) / u - 14;
  const k = Math.min(7, availablePx / (last - start + 2 * pad)) * u;
  const x0 = g.start - leftPx * u;
  const ix = (y: number) => x0 + (y - start + pad) * k;
  const hw0 = hw(start);
  const bottom = -hw0 - 9 * u;
  const top = bottom - 14 * u;
  const chain = top - 5 * u;
  const font = PX.font * u;
  const m = (v: number) => formatMeasure(v, unit);
  const segments = ticks.slice(1).map((t, i) => ({
    part: t.part!,
    a: ticks[i]!.y,
    b: t.y,
  }));
  // Labels that do not fit their segment alternate with a row above.
  const len = (s: { a: number; b: number }) => (s.b - s.a) / stretch;
  const crowded = segments.some((s) => (s.b - s.a) * k < (m(len(s)).length * 5.4 + 4) * u);
  const fretW = Math.max(g.slots.find((s) => s.fret === 0)?.width ?? 0, 0.3) * k;

  return (
    <g className="head-detail" data-testid="dim-head-end">
      <rect
        className="board"
        x={ix(start)}
        y={top}
        width={ix(last + pad) - ix(start)}
        height={bottom - top}
      />
      {g.nutSlot && (
        <rect
          className="nut-slot"
          x={ix(g.nutSlot.yStart)}
          y={top}
          width={ix(g.nutSlot.yEnd) - ix(g.nutSlot.yStart)}
          height={bottom - top}
        />
      )}
      {zero && (
        <rect className="slot" x={ix(0) - fretW / 2} y={top} width={fretW} height={bottom - top} />
      )}
      {/* Where the detail comes from. */}
      <path
        className="hair head-link"
        d={`M${ix((start + last) / 2)},${bottom} L${(start + last) / 2},${-hw0 - 1.5 * u}`}
      />
      {ticks.map((t) => (
        <path key={t.y} className="hair" d={`M${ix(t.y)},${top - u} V${chain - 3 * u}`} />
      ))}
      <path className="hair" d={`M${ix(start)},${chain} H${ix(last)}`} />
      {segments.map((s, i) => {
        const x = (ix(s.a) + ix(s.b)) / 2;
        const y = chain - (crowded && i % 2 === 1 ? 10 * u : 0);
        const text = m(len(s));
        const w = (text.length * 5.4 + 4) * u;
        return (
          <g key={s.part} data-testid={`dim-head-${s.part}`}>
            <rect className="label-gap" x={x - w / 2} y={y - 8 * u} width={w} height={11 * u} />
            <text
              className={s.part === 'zero' && active === 0 ? 'active' : undefined}
              x={x}
              y={y + 0.5 * u}
              fontSize={font}
              textAnchor="middle"
            >
              {text}
            </text>
          </g>
        );
      })}
    </g>
  );
}
