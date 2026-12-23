import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Fixture } from '../config/cam';
import type { FretboardGeometry } from '../core/fretboard';
import { slotCorners } from '../core/geometry/slots';
import type { FretboardParams } from '../core/params';
import {
  gridPoints,
  gridToBoard,
  holeFitsBoard,
  MAX_GRID_PINS,
  MIN_GRID_PINS,
  sameGridPoint,
  type GridPoint,
} from '../core/pins';
import { formatInputValue, formatLength, formatMeasure, type LengthUnit } from '../core/units';

interface FixtureView2DProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  fixture: Fixture;
  /** The picked grid points, in the order they were picked. */
  picked: GridPoint[];
  unit: LengthUnit;
  onToggle: (point: GridPoint) => void;
  onClear: () => void;
}

/** Layout in screen pixels (converted with `u`, the millimetres per pixel). */
const PX = { margin: 14, top: 26, row: 44, bottom: 8, font: 9, caption: 8, dot: 1, gap: 4 };
const DEFAULT_WIDTH_PX = 900;

/**
 * The Fixture tab (iteration 23, mockup variant A): the fixture plate from above with its grid of
 * pin holes and the board as it lies for the frontside (nut on the left, treble side up, as in the
 * top view). Grid points on the wood can be picked (2–8); the picked pins show their distance from
 * the centerline on the wood and their distance from the nut in a row below the plate.
 */
export function FixtureView2D({
  params,
  geometry: g,
  fixture,
  picked,
  unit,
  onToggle,
  onClear,
}: FixtureView2DProps) {
  const { t } = useTranslation();
  const wrapRef = useRef<HTMLDivElement>(null);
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

  const { nut, sizeX, sizeY, pinGrid } = fixture;
  const r = pinGrid.pinDiameter / 2;
  // Screen coordinates in mm, as in the top view: x = board y (nut at 0), y = −board x (treble up).
  const plate = { x: nut.y - sizeY, y: nut.x - sizeX, w: sizeY, h: sizeX };
  const u = (plate.w + 1) / Math.max(widthPx - 2 * PX.margin, 100);
  const points = useMemo(
    () =>
      gridPoints(fixture).map((p) => {
        const b = gridToBoard(fixture, p);
        return { p, b, fits: holeFitsBoard(params, g, b, r) };
      }),
    [fixture, params, g, r],
  );
  const isPicked = (p: GridPoint) => picked.some((q) => sameGridPoint(p, q));
  const pins = picked.map((p) => gridToBoard(fixture, p));
  const font = PX.font * u;
  // The distances from the nut stand vertically below the plate (reading upward), so pins one grid
  // step apart do not overlap; their top is at `labelTop`, the band ends at `rowY`.
  const labelTop = plate.y + plate.h + 6 * u;
  const rowY = plate.y + plate.h + PX.row * u;
  const viewBox = [
    plate.x - PX.margin * u,
    plate.y - PX.top * u,
    plate.w + 2 * PX.margin * u,
    plate.h + (PX.top + PX.row + PX.bottom) * u,
  ];
  const outline = g.outline.map((pt) => `${pt.y},${-pt.x}`).join(' ');
  // The treble edge at the head end, for the "Nut" label above it.
  const headTop = -Math.max(
    ...g.outline.filter((pt) => pt.y < (g.start + g.end) / 2).map((pt) => pt.x),
  );
  const m = (v: number) => formatMeasure(v, unit);
  const labelW = (text: string) => (text.length * 5.4 + 6) * u;
  // One label per distance from the nut; pins at the same distance share it.
  const rows = [...new Set(pins.map((p) => p.y))].sort((a, b) => a - b);

  return (
    <div className="fixture-tab" ref={wrapRef}>
      <div className="fixture-head">
        <span data-testid="fixture-status">
          {t('fixtureView.head', {
            count: picked.length,
            min: MIN_GRID_PINS,
            max: MAX_GRID_PINS,
            diameter: formatLength(pinGrid.pinDiameter, unit),
            tool: pinGrid.toolNumber,
          })}
        </span>
        <button
          type="button"
          className="link-button"
          onClick={onClear}
          disabled={picked.length === 0}
        >
          {t('fixtureView.clear')}
        </button>
      </div>
      <svg
        className="top-view fixture-view"
        viewBox={viewBox.join(' ')}
        role="figure"
        aria-label={t('fixtureView.label')}
        data-testid="fixture-view"
      >
        <rect className="plate" x={plate.x} y={plate.y} width={plate.w} height={plate.h} rx={2} />
        <text className="plate-label" x={plate.x} y={plate.y - 8 * u} fontSize={PX.caption * u}>
          {t('fixtureView.plate', {
            name: fixture.name,
            size: `${formatInputValue(sizeX, unit)} × ${formatInputValue(sizeY, unit)} ${unit}`,
            pitch: `${formatInputValue(pinGrid.pitch, unit)} ${unit}`,
          })}
        </text>
        {points
          .filter((q) => !q.fits)
          .map(({ p, b }) => (
            <circle
              key={`${p.col},${p.row}`}
              className="grid-dot"
              cx={b.y}
              cy={-b.x}
              r={PX.dot * u}
            />
          ))}
        <polygon className="board" points={outline} />
        <line className="centerline" x1={g.start} y1={0} x2={g.end} y2={0} />
        {g.slots.map((s) => (
          <polygon
            key={s.fret}
            className={`slot ${s.kind}`}
            points={slotCorners(s)
              .map((c) => `${c.y},${-c.x}`)
              .join(' ')}
          />
        ))}
        <text className="side-label" x={g.start} y={headTop - 6 * u} fontSize={PX.caption * u}>
          {t('fixtureView.nut')}
        </text>
        <text
          className="side-label"
          x={g.end + 6 * u}
          y={-Math.max(...g.outline.map((p) => p.x)) + 4 * u}
          fontSize={PX.caption * u}
        >
          {t('view.treble')}
        </text>
        <text
          className="side-label"
          x={g.end + 6 * u}
          y={-Math.min(...g.outline.map((p) => p.x))}
          fontSize={PX.caption * u}
        >
          {t('view.bass')}
        </text>
        {/* The measures of the picked pins: from the nut below the plate, from the centerline on the wood. */}
        {pins.length > 0 && (
          <>
            <line
              className="hair"
              x1={0}
              y1={g.outline.reduce((a, p) => Math.max(a, -p.x), 0)}
              x2={0}
              y2={rowY + 3 * u}
            />
            <text
              className="unit-note"
              x={plate.x + plate.w}
              y={rowY}
              fontSize={PX.caption * u}
              textAnchor="end"
            >
              {unit}
            </text>
          </>
        )}
        {rows.map((y) => {
          const lowest = Math.max(...pins.filter((p) => p.y === y).map((p) => -p.x));
          return (
            <g key={y}>
              <line
                className="hair pin-extension"
                x1={y}
                y1={lowest + r}
                x2={y}
                y2={labelTop - 2 * u}
              />
              <text
                x={y}
                y={labelTop}
                fontSize={font}
                textAnchor="end"
                dominantBaseline="central"
                transform={`rotate(-90 ${y} ${labelTop})`}
                data-testid="grid-pin-nut-distance"
              >
                {m(y)}
              </text>
            </g>
          );
        })}
        {pins.map((pin, i) => {
          const label = m(Math.abs(pin.x));
          const lw = labelW(label);
          const lh = 11 * u;
          // The label's centre, right of the pin.
          const cx = pin.y + r + PX.gap * u + lh / 2;
          return (
            <g key={i} className="grid-pin" data-testid="grid-pin">
              {Math.abs(pin.x) > r && (
                <line
                  className="on-wood-line"
                  x1={pin.y}
                  y1={0}
                  x2={pin.y}
                  y2={-pin.x + Math.sign(pin.x) * r}
                />
              )}
              {/* Vertical, reading upward, so pins one grid step apart along the board keep their labels apart. */}
              <g transform={`rotate(-90 ${cx} ${-pin.x})`}>
                <rect
                  className="on-wood-label"
                  x={cx - lw / 2}
                  y={-pin.x - lh / 2}
                  width={lw}
                  height={lh}
                  rx={2 * u}
                />
                <text
                  className="on-wood"
                  x={cx}
                  y={-pin.x}
                  fontSize={font}
                  textAnchor="middle"
                  dominantBaseline="central"
                  data-testid="grid-pin-center-distance"
                >
                  {label}
                </text>
              </g>
              <circle className="pin-halo" cx={pin.y} cy={-pin.x} r={r + 2 * u} />
              <circle className="pin" cx={pin.y} cy={-pin.x} r={r} />
            </g>
          );
        })}
        {points
          // At the maximum only the picked pins stay clickable, to drop one.
          .filter((q) => isPicked(q.p) || (q.fits && picked.length < MAX_GRID_PINS))
          .map(({ p, b }) => {
            const on = isPicked(p);
            return (
              <g key={`${p.col},${p.row}`} className={`grid-pick ${on ? 'picked' : ''}`}>
                {!on && <circle className="pick" cx={b.y} cy={-b.x} r={1.6 * u} />}
                <circle
                  className="pick-hit"
                  cx={b.y}
                  cy={-b.x}
                  r={Math.min(4.6, pinGrid.pitch / 2)}
                  role="button"
                  tabIndex={on ? 0 : -1}
                  aria-pressed={on}
                  aria-label={t('fixtureView.point', {
                    y: formatLength(b.y, unit),
                    x: formatLength(b.x, unit),
                  })}
                  data-testid={`grid-point-${p.col}_${p.row}`}
                  onClick={() => onToggle(p)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onToggle(p);
                    }
                  }}
                />
                {/* The focus ring: just outside the pin or the ring, not around the larger hit area. */}
                <circle
                  className="focus-ring"
                  cx={b.y}
                  cy={-b.x}
                  r={(on ? r + 2 * u : 1.6 * u) + 1.2 * u}
                />
              </g>
            );
          })}
      </svg>
    </div>
  );
}
