import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import { edgePoint, fretLine } from '../core/geometry/fan';
import { widthAt } from '../core/geometry/outline';
import {
  MAX_SIDE_DOTS_PER_FRET,
  SIDE_DOT_ALIGNS,
  SIDE_DOT_POSITIONS,
  type FretboardParams,
  type SideDotAlign,
  type SideDotFret,
  type SideDotPosition,
} from '../core/params';
import {
  bassEdge,
  dotCentres,
  dotHeight,
  fretHalfSpan,
  validateSideDots,
  type SideDotIssue,
} from '../core/sideDots';
import { SIDE_DOT_CONFIG } from '../config/sideDots';
import { formatMeasure, type LengthUnit } from '../core/units';
import { useDesignStore } from '../state/designStore';
import { CellInput } from './CellInput';
import { issueMessage } from './issues';
import { NumberField } from './NumberField';

interface SideDotsViewProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
}

/** The tilt of the view: the top face is seen foreshortened above the edge (24° from the side). */
const TILT = (24 * Math.PI) / 180;
const K = Math.sin(TILT);
const C = Math.cos(TILT);
/** Layout in screen pixels (converted with `u`, the millimetres per pixel). */
const PX = { side: 14, top: 8, numbers: 22, measures: 62, font: 9, label: 11 };
const EDITOR_REM = 22;

function useWidth(ref: React.RefObject<HTMLElement | null>, fallback: number) {
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width ?? 0;
      if (w > 0) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** Along-edge positions and the top-face depth of the board, shared by both drawings. */
function edgeModel(p: FretboardParams, g: FretboardGeometry) {
  const { origin, dir } = bassEdge(p);
  const along = (pt: { x: number; y: number }) =>
    (pt.x - origin.x) * dir.x + (pt.y - origin.y) * dir.y;
  /** A cross line on the top face: its bass end along the edge and the shift of its treble end. */
  const cross = (line: { y: number; slope: number }) => {
    const b = edgePoint(p, line, -1);
    const t = edgePoint(p, line, 1);
    return { s: along(b), shift: t.y - b.y, depth: widthAt(p, (b.y + t.y) / 2) * K };
  };
  const frets = Array.from({ length: p.fretCount + 1 }, (_, n) => ({
    n,
    half: fretHalfSpan(p, n),
    ...cross(fretLine(p, n)),
  }));
  return { start: cross(g.startLine), end: cross(g.endLine), frets };
}

interface DrawingProps {
  params: FretboardParams;
  model: ReturnType<typeof edgeModel>;
  /** Along-edge range to show. */
  s0: number;
  s1: number;
  widthPx: number;
  selected: number;
  onSelect: (fret: number) => void;
  /** The top face is cut off at this depth (mm, already foreshortened); the whole width if absent. */
  topDepth?: number;
  measures?: boolean;
  unit: LengthUnit;
  label: string;
}

/**
 * The bass edge seen from the player, slightly from above (iteration 24, mockup variant A): the
 * top face foreshortened with the frets, the edge with the fret slots and the dots, fret numbers
 * below. Each fret space is a button that selects the fret.
 */
function EdgeDrawing(props: DrawingProps) {
  const { params: p, model, s0, s1, widthPx, selected, onSelect, measures, unit } = props;
  const { t } = useTranslation();
  const T = p.thickness * C;
  const fullDepth = Math.max(model.start.depth, model.end.depth);
  const topDepth = props.topDepth ?? fullDepth;
  const u0 = (s1 - s0) / Math.max(widthPx - 2 * PX.side, 100);
  const vb = {
    x: s0 - PX.side * u0,
    y: -topDepth - PX.top * u0,
    w: s1 - s0 + 2 * PX.side * u0,
    h: topDepth + PX.top * u0 + T + (measures ? PX.measures : PX.numbers) * u0,
  };
  const u = vb.w / widthPx;
  const top = (d: number) => -Math.min(d, topDepth);
  const clipId = `side-dots-clip-${measures ? 'detail' : 'overview'}`;
  const slotDepth = (p.fretless ? p.fretLineDepth : p.fretSlotDepth) * C;
  const entries = new Map(p.sideDotFrets.map((f) => [f.fret, f]));
  const numbersY = T + 12 * u;
  // The fret spaces in the range shown.
  const spaces = model.frets.slice(1).filter((f) => f.s > s0 && model.frets[f.n - 1]!.s < s1);

  return (
    <svg
      className="side-dots-view"
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      role="figure"
      aria-label={props.label}
      data-testid={measures ? 'side-dots-detail' : 'side-dots-overview'}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={s0} y={-topDepth - 1} width={s1 - s0} height={topDepth + T + 2} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <polygon
          className="top-face"
          points={[
            [model.start.s, 0],
            [model.end.s, 0],
            [model.end.s + model.end.shift, top(model.end.depth)],
            [model.start.s + model.start.shift, top(model.start.depth)],
          ]
            .map((q) => q.join(','))
            .join(' ')}
        />
        <rect
          className="edge"
          x={model.start.s}
          y={0}
          width={model.end.s - model.start.s}
          height={T}
        />
        {/* The centre line of the edge, where centred dots sit (half the thickness). */}
        <line
          className="edge-centerline"
          data-testid="side-dots-centerline"
          x1={model.start.s}
          y1={T / 2}
          x2={model.end.s}
          y2={T / 2}
        />
        {/* In the detail: the middle between the two frets, across the edge. */}
        {measures && selected >= 1 && selected <= p.fretCount && (
          <line
            className="edge-centerline"
            data-testid="side-dots-fret-middle"
            x1={(model.frets[selected - 1]!.s + model.frets[selected]!.s) / 2}
            y1={0}
            x2={(model.frets[selected - 1]!.s + model.frets[selected]!.s) / 2}
            y2={T}
          />
        )}
        {model.frets.map((f) => (
          <g key={f.n}>
            {(f.n > 0 || f.half > 0) && (
              <line className="fret" x1={f.s} y1={0} x2={f.s + f.shift} y2={top(f.depth)} />
            )}
            {f.half > 0 && slotDepth > 0 && (
              <rect
                className="notch"
                x={f.s - f.half}
                y={0}
                width={2 * f.half}
                height={slotDepth}
              />
            )}
          </g>
        ))}
        {spaces.map((f) => {
          const a = model.frets[f.n - 1]!;
          const entry = entries.get(f.n);
          const centres = entry ? dotCentres(p, entry) : [];
          const on = f.n === selected;
          return (
            <g
              key={f.n}
              className={`space${on ? ' selected' : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={t('sideDotsView.space', { n: f.n, count: centres.length })}
              data-testid={`${measures ? 'detail' : 'overview'}-fret-${f.n}`}
              onClick={() => onSelect(f.n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(f.n);
                }
              }}
            >
              <rect
                className="band"
                x={a.s}
                y={top(fullDepth)}
                width={f.s - a.s}
                height={T - top(fullDepth)}
              />
              {centres.map((s, i) => {
                const dot = entry!.dots[i]!;
                return (
                  <ellipse
                    key={i}
                    className="dot"
                    data-testid="side-dot"
                    cx={s}
                    cy={T - dotHeight(p, dot) * C}
                    rx={dot.diameter / 2}
                    ry={(dot.diameter / 2) * C}
                  />
                );
              })}
            </g>
          );
        })}
      </g>
      {spaces.map((f) => {
        const mid = (model.frets[f.n - 1]!.s + f.s) / 2;
        if (mid < s0 || mid > s1) return null;
        return (
          <text
            key={f.n}
            className={f.n === selected || f.n === 12 ? 'active' : undefined}
            x={mid}
            y={numbersY}
            fontSize={PX.font * u}
            textAnchor="middle"
          >
            {f.n}
          </text>
        );
      })}
      {measures && <Measures {...props} u={u} T={T} numbersY={numbersY} unit={unit} />}
    </svg>
  );
}

/** The measures of the selected fret: distances to the frets and between the dots, the heights. */
function Measures({
  params: p,
  model,
  selected,
  u,
  T,
  numbersY,
  unit,
}: DrawingProps & { u: number; T: number; numbersY: number }) {
  const entry = p.sideDotFrets.find((f) => f.fret === selected);
  if (!entry) return null;
  const centres = dotCentres(p, entry);
  const a = model.frets[selected - 1]!.s;
  const b = model.frets[selected]!.s;
  const rowY = numbersY + 22 * u;
  const m = (v: number) => formatMeasure(v, unit);
  const parts: ReactNode[] = [];
  const seg = (key: string, x1: number, x2: number) => {
    parts.push(
      <g key={key} data-testid="side-dot-measure">
        <line className="hair" x1={x1} y1={rowY} x2={x2} y2={rowY} />
        <line className="hair" x1={x1} y1={rowY - 3 * u} x2={x1} y2={rowY + 3 * u} />
        <line className="hair" x1={x2} y1={rowY - 3 * u} x2={x2} y2={rowY + 3 * u} />
        <text x={(x1 + x2) / 2} y={rowY - 4 * u} fontSize={PX.font * u} textAnchor="middle">
          {m(x2 - x1)}
        </text>
      </g>,
    );
  };
  if (entry.align !== 'right') seg('from-a', a, centres[0]!);
  if (entry.align !== 'left') seg('to-b', centres.at(-1)!, b);
  for (let i = 1; i < centres.length; i++) seg(`gap-${i}`, centres[i - 1]!, centres[i]!);
  const labelH = PX.label * u;
  return (
    <g className="side-dot-measures">
      {[a, b, ...centres].map((x, i) => (
        <line key={i} className="hair extension" x1={x} y1={T + 2 * u} x2={x} y2={rowY - 3 * u} />
      ))}
      {parts}
      {entry.dots.map((dot, i) => {
        const z = dotHeight(p, dot);
        const fromTop = dot.position === 'front';
        const x = centres[i]! + dot.diameter / 2 + 6 * u;
        const yRef = fromTop ? 0 : T;
        const yDot = T - z * C;
        const text = m(fromTop ? p.thickness - z : z);
        const w = (text.length * 5.4 + 6) * u;
        const ly = (yRef + yDot) / 2;
        return (
          <g key={i} data-testid="side-dot-height">
            <line className="on-wood-line" x1={x} y1={yRef} x2={x} y2={yDot} />
            <line className="on-wood-line" x1={centres[i]!} y1={yDot} x2={x} y2={yDot} />
            <rect
              className="on-wood-label"
              x={x + 2 * u}
              y={ly - labelH / 2}
              width={w}
              height={labelH}
              rx={2 * u}
            />
            <text
              className="on-wood"
              x={x + 2 * u + w / 2}
              y={ly}
              fontSize={PX.font * u}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {text}
            </text>
          </g>
        );
      })}
      <text className="unit-note" x={b + 14 * u} y={rowY} fontSize={PX.font * u}>
        {unit}
      </text>
    </g>
  );
}

/** The fields of the selected fret: dots, spacing, alignment, offset and one row per dot. */
function FretEditor({
  params: p,
  fret,
  unit,
  issues,
}: {
  params: FretboardParams;
  fret: number;
  unit: LengthUnit;
  issues: SideDotIssue[];
}) {
  const { t } = useTranslation();
  const { setSideDotCount, setSideDotFret, setSideDot } = useDesignStore();
  const entry: SideDotFret | undefined = p.sideDotFrets.find((f) => f.fret === fret);
  const count = entry?.dots.length ?? 0;
  const align = entry?.align ?? 'center';
  const own = issues.filter((i) => i.fret === fret);
  const fretErrors = (field: string) =>
    own
      .filter((i) => i.dot === undefined && i.field === field)
      .map((i) => issueMessage(i, unit, t));
  const dotErrors = own
    .filter((i) => i.dot !== undefined)
    .map((i) => t('sideDotsView.dotError', { n: i.dot! + 1, message: issueMessage(i, unit, t) }));
  const offsetLabel =
    align === 'right'
      ? t('sideDotsView.fromFret', { n: fret })
      : fret === 1
        ? t('sideDotsView.fromNut')
        : t('sideDotsView.fromFret', { n: fret - 1 });

  return (
    <div className="side-dot-editor" data-testid="side-dot-editor">
      <h3>
        {t('sideDotsView.fret', { n: fret })}{' '}
        <span>
          ·{' '}
          {fret === 1
            ? t('sideDotsView.betweenNut')
            : t('sideDotsView.between', { a: fret - 1, b: fret })}
        </span>
      </h3>
      <div className="side-dot-pair">
        <div className="field-wrap">
          <div className="field framed">
            <div className="field-head">
              <label htmlFor="side-dot-count">{t('sideDotsView.count')}</label>
            </div>
            <select
              id="side-dot-count"
              data-testid="side-dot-count"
              value={count}
              onChange={(e) => setSideDotCount(fret, Number(e.target.value))}
            >
              {Array.from({ length: MAX_SIDE_DOTS_PER_FRET + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n === 0 ? t('sideDotsView.none') : n}
                </option>
              ))}
            </select>
          </div>
        </div>
        <NumberField
          label={t('sideDotsView.spacing')}
          value={entry?.spacing ?? SIDE_DOT_CONFIG.spacing}
          kind="length"
          unit={unit}
          testId="side-dot-spacing"
          disabled={count < 2}
          errors={fretErrors('spacing')}
          onChange={(v) => setSideDotFret(fret, { spacing: v })}
        />
        <div className="field-wrap">
          <div className="field framed" aria-disabled={count === 0 || undefined}>
            <div className="field-head">
              <label htmlFor="side-dot-align">{t('sideDotsView.align')}</label>
            </div>
            <select
              id="side-dot-align"
              data-testid="side-dot-align"
              value={align}
              disabled={count === 0}
              onChange={(e) => setSideDotFret(fret, { align: e.target.value as SideDotAlign })}
            >
              {SIDE_DOT_ALIGNS.map((a) => (
                <option key={a} value={a}>
                  {t(`sideDotsView.aligns.${a}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <NumberField
          label={offsetLabel}
          value={entry?.offset ?? SIDE_DOT_CONFIG.offset}
          kind="length"
          unit={unit}
          testId="side-dot-offset"
          disabled={count === 0 || align === 'center'}
          errors={fretErrors('offset')}
          onChange={(v) => setSideDotFret(fret, { offset: v })}
        />
      </div>
      <div className="side-dot-table" role="table" aria-label={t('sideDotsView.fret', { n: fret })}>
        <div className="side-dot-row head" role="row">
          <span role="columnheader" />
          <span role="columnheader">{t('sideDotsView.diameter')}</span>
          <span role="columnheader">{t('sideDotsView.position')}</span>
          <span role="columnheader">{t('sideDotsView.distance')}</span>
          <span role="columnheader">{t('sideDotsView.depth')}</span>
        </div>
        {Array.from({ length: MAX_SIDE_DOTS_PER_FRET }, (_, i) => {
          const dot = entry?.dots[i];
          // Rows beyond the count keep their place, so the layout does not move.
          if (!dot) return <div key={i} className="side-dot-row placeholder" aria-hidden="true" />;
          const invalid = (field: string) => own.some((x) => x.dot === i && x.field === field);
          const n = i + 1;
          return (
            <div key={i} className="side-dot-row" role="row" data-testid={`side-dot-row-${i}`}>
              <span className="num" role="cell">
                {n}
              </span>
              <span className="cell" role="cell">
                <CellInput
                  value={dot.diameter}
                  kind="length"
                  unit={unit}
                  label={t('sideDotsView.dotDiameter', { n })}
                  testId={`side-dot-${i}-diameter`}
                  invalid={invalid('diameter')}
                  onChange={(v) => setSideDot(fret, i, { diameter: v })}
                />
              </span>
              <span className="cell" role="cell">
                <select
                  aria-label={t('sideDotsView.dotPosition', { n })}
                  data-testid={`side-dot-${i}-position`}
                  value={dot.position}
                  onChange={(e) =>
                    setSideDot(fret, i, { position: e.target.value as SideDotPosition })
                  }
                >
                  {SIDE_DOT_POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {t(`sideDotsView.positions.${pos}`)}
                    </option>
                  ))}
                </select>
              </span>
              <span className="cell" role="cell">
                <CellInput
                  value={dot.position === 'center' ? null : dot.distance}
                  placeholder={dot.position === 'center' ? p.thickness / 2 : undefined}
                  kind="length"
                  unit={unit}
                  label={t('sideDotsView.dotDistance', { n })}
                  testId={`side-dot-${i}-distance`}
                  disabled={dot.position === 'center'}
                  invalid={invalid('distance')}
                  onChange={(v) => setSideDot(fret, i, { distance: v })}
                />
              </span>
              <span className="cell" role="cell">
                <CellInput
                  value={dot.depth}
                  placeholder={SIDE_DOT_CONFIG.depth}
                  kind="length"
                  unit={unit}
                  label={t('sideDotsView.dotDepth', { n })}
                  testId={`side-dot-${i}-depth`}
                  invalid={invalid('depth')}
                  onChange={(v) => setSideDot(fret, i, { depth: v })}
                  onClear={() => setSideDot(fret, i, { depth: null })}
                />
              </span>
            </div>
          );
        })}
        <span className="side-dot-unit">{unit}</span>
      </div>
      {dotErrors.length > 0 && (
        <div className="field-error" role="alert" data-testid="side-dot-errors">
          {dotErrors.map((msg) => (
            <p key={msg}>{msg}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The Side dots tab (iteration 24, mockup variant A "Overview + detail"): the whole bass edge
 * tilted on top, the selected fret magnified below with its measures, and its fields beside it.
 */
export function SideDotsView({ params: p, geometry: g, unit }: SideDotsViewProps) {
  const { t } = useTranslation();
  const resetSideDots = useDesignStore((s) => s.resetSideDots);
  const overviewRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const overviewWidth = useWidth(overviewRef, 1000);
  const detailWidth = useWidth(detailRef, 520);
  const [chosen, setChosen] = useState<number | null>(null);
  const onBoard = p.sideDotFrets.filter((f) => f.fret <= p.fretCount);
  const fallback =
    onBoard.find((f) => f.fret === 12)?.fret ?? onBoard[0]?.fret ?? Math.min(12, p.fretCount);
  const selected = chosen !== null && chosen <= p.fretCount ? chosen : fallback;
  const model = edgeModel(p, g);
  const issues = validateSideDots(p);
  const a = model.frets[selected - 1]!.s;
  const b = model.frets[selected]!.s;
  const margin = Math.max(4, (b - a) * 0.15);
  const dots = g.sideDots.length;

  return (
    <div className="side-dots-tab">
      <div className="fixture-head">
        <span data-testid="side-dots-status">
          {t('sideDotsView.head', { dots, frets: new Set(g.sideDots.map((d) => d.fret)).size })}
        </span>
        <button type="button" className="link-button" onClick={resetSideDots}>
          {t('sideDotsView.reset')}
        </button>
      </div>
      <div className="side-dots-frame" ref={overviewRef}>
        <EdgeDrawing
          params={p}
          model={model}
          s0={model.start.s}
          s1={model.end.s}
          widthPx={overviewWidth}
          selected={selected}
          onSelect={setChosen}
          unit={unit}
          label={t('sideDotsView.label')}
        />
      </div>
      <div
        className="side-dots-frame side-dots-detail"
        style={{ gridTemplateColumns: `minmax(0, 1fr) ${EDITOR_REM}rem` }}
      >
        <div ref={detailRef}>
          <EdgeDrawing
            params={p}
            model={model}
            s0={a - margin}
            s1={b + margin}
            widthPx={detailWidth}
            selected={selected}
            onSelect={setChosen}
            topDepth={7}
            measures
            unit={unit}
            label={t('sideDotsView.fret', { n: selected })}
          />
        </div>
        <FretEditor params={p} fret={selected} unit={unit} issues={issues} />
      </div>
    </div>
  );
}
