import { useId, useMemo, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import { fretMeasures, type FretMeasures } from '../core/geometry/measures';
import { halfWidthAt } from '../core/geometry/outline';
import type { FretboardParams } from '../core/params';
import { formatLength, type LengthUnit } from '../core/units';
import { DEFAULT_DISPLAY, type DisplayOptions } from '../state/displayStore';

interface TopView2DProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
  /** The reference elements to show (display panel, iteration 15). */
  display?: DisplayOptions;
}

/** The fret under the pointer (or with keyboard focus) and where to show its card, in px. */
interface Hover {
  fret: number;
  x: number;
  y: number;
  /** Show the card left of the fret (right half of the view). */
  flip: boolean;
}

const MARGIN = { left: 16, right: 16, top: 8, bottom: 22 };
const FONT = 3.2;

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
}: TopView2DProps) {
  const { t } = useTranslation();
  const wrapRef = useRef<HTMLDivElement>(null);
  const cardId = useId();
  const [hover, setHover] = useState<Hover | null>(null);
  const measures = useMemo(() => fretMeasures(params, g.frets, g.slots), [params, g]);
  const hovered = hover ? measures.find((m) => m.number === hover.fret) : undefined;
  // The zero fret (iteration 16): fret 0 at y = 0. The nut is at its front face, or else against
  // the head end of the board.
  const zero = g.slots.find((s) => s.fret === 0);
  const nutY = g.nutSlot ? g.nutSlot.yEnd : g.start;

  const show = (fret: number) => (e: MouseEvent<SVGRectElement> | FocusEvent<SVGRectElement>) => {
    const wrap = wrapRef.current?.getBoundingClientRect();
    const r = e.currentTarget.getBoundingClientRect();
    if (!wrap) return;
    const x = r.left + r.width / 2 - wrap.left;
    setHover({ fret, x, y: r.top - wrap.top, flip: x > wrap.width / 2 });
  };
  const hide = () => setHover(null);
  /** Hit zone of each fret: from halfway to the previous fret (or the nut) to halfway to the next. */
  const zones = g.frets.map((f, i) => {
    const prev = i === 0 ? 0 : g.frets[i - 1]!.y;
    const next = g.frets[i + 1]?.y ?? Math.min(g.end, f.y + (f.y - prev) / 2);
    return { fret: f.number, y0: (prev + f.y) / 2, y1: (f.y + next) / 2 };
  });
  if (zero) zones.unshift({ fret: 0, y0: nutY, y1: (g.frets[0]?.y ?? 2 * zero.width) / 2 });
  const hwZone = Math.max(g.stations.nut.width, g.stations.end.width) / 2;
  const hwNut = g.stations.nut.width / 2;
  const hoveredFret =
    hover?.fret === 0
      ? { line: { a: { x: -hwNut, y: 0 }, b: { x: hwNut, y: 0 } } }
      : hover
        ? g.frets.find((f) => f.number === hover.fret)
        : undefined;
  const hwMax = Math.max(g.stations.nut.width, g.stations.end.width) / 2;
  const x0 = g.start; // screen x of the head end (≤ 0)
  const viewBox = [
    x0 - MARGIN.left,
    -hwMax - MARGIN.top,
    g.length + MARGIN.left + MARGIN.right,
    2 * hwMax + MARGIN.top + MARGIN.bottom,
  ].join(' ');
  const outline = g.outline.map((p) => `${p.x},${p.y}`).join(' ');
  const nutSlot =
    g.nutSlot &&
    [
      [-1, g.nutSlot.yStart],
      [1, g.nutSlot.yStart],
      [1, g.nutSlot.yEnd],
      [-1, g.nutSlot.yEnd],
    ]
      .map(([side, y]) => `${side! * halfWidthAt(params, y!)},${y}`)
      .join(' ');
  const dimY = hwMax + 15; // screen y of the length dimension line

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
          {g.slots.map((s) => (
            <rect
              key={s.fret}
              className={`slot ${s.kind}`}
              data-testid="fret-slot"
              x={s.xMin}
              y={s.y - s.width / 2}
              width={s.xMax - s.xMin}
              height={s.width}
            />
          ))}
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

        {/* Annotations in screen coordinates. */}
        {display.fretNumbers && zero && (
          <text
            className="fret-number"
            x={0}
            y={hwMax + 5}
            fontSize={FONT * 0.8}
            textAnchor="middle"
            data-testid="fret-number-0"
          >
            0
          </text>
        )}
        {display.fretNumbers &&
          g.frets.map((f) => (
            <text
              key={f.number}
              className="fret-number"
              x={f.y}
              y={hwMax + 5}
              fontSize={FONT * 0.8}
              textAnchor="middle"
            >
              {f.number}
            </text>
          ))}
        {display.measures && (
          <g className="dimension" data-testid="measures">
            <line x1={x0} y1={dimY} x2={g.end} y2={dimY} />
            <line x1={x0} y1={dimY - 2} x2={x0} y2={dimY + 2} />
            <line x1={g.end} y1={dimY - 2} x2={g.end} y2={dimY + 2} />
            <text
              x={(x0 + g.end) / 2}
              y={dimY - 1.5}
              fontSize={FONT}
              textAnchor="middle"
              data-testid="dim-length"
            >
              {formatLength(g.length, unit)}
            </text>
            <text
              x={x0 - 7}
              y={0}
              fontSize={FONT}
              textAnchor="middle"
              transform={`rotate(-90 ${x0 - 7} 0)`}
              data-testid="dim-width-nut"
            >
              {formatLength(g.stations.nut.width, unit)}
            </text>
            <text
              x={g.end + 6}
              y={0}
              fontSize={FONT}
              textAnchor="middle"
              transform={`rotate(-90 ${g.end + 6} 0)`}
              data-testid="dim-width-end"
            >
              {formatLength(g.stations.end.width, unit)}
            </text>
          </g>
        )}
        <text x={x0 - MARGIN.left + 1} y={-hwMax - 2} fontSize={FONT * 0.8} className="side-label">
          {t('view.treble')}
        </text>
        <text x={x0 - MARGIN.left + 1} y={hwMax + 5} fontSize={FONT * 0.8} className="side-label">
          {t('view.bass')}
        </text>

        {/* Hover / focus zones of the frets, on top of everything. */}
        <g transform="matrix(0,-1,1,0,0,0)">
          {zones.map((z) => (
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
        <dt>{t('info.fromNut')}</dt>
        <dd>{len(m.fromNut)}</dd>
        <dt>{t('info.fromPrevious')}</dt>
        <dd>{len(m.fromPrevious)}</dd>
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
