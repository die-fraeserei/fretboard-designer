import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import type { BoardPins } from '../core/pins';
import { formatMeasure, type LengthUnit } from '../core/units';

interface BottomView2DProps {
  geometry: FretboardGeometry;
  pins: BoardPins;
  unit: LengthUnit;
  /** Show the centerline (display panel). */
  centerline: boolean;
  /** Millimetres per screen pixel, and the left edge and width of the top view (same scale). */
  u: number;
  x: number;
  width: number;
  hwMax: number;
}

/** Layout in screen pixels, like the top view's (iteration 19). */
const PX = { top: 26, row: 22, bottom: 34, font: 9, caption: 8, labelGap: 4 };

/**
 * The glue face seen from below (iteration 19, mockup V1), under the top view at the same scale:
 * the nut stays on the left, the treble side is now at the bottom. It shows the index pin holes
 * with their distance from the nut (a row under the board) and from the centerline (on the wood).
 * Hovering a pin emphasises its measures.
 */
export function BottomView2D({
  geometry: g,
  pins,
  unit,
  centerline,
  u,
  x,
  width,
  hwMax,
}: BottomView2DProps) {
  const { t } = useTranslation();
  const m = (v: number) => formatMeasure(v, unit);
  const font = PX.font * u;
  const r = pins.diameter / 2;
  const rowY = hwMax + PX.row * u;
  const viewBox = [x, -hwMax - PX.top * u, width, 2 * hwMax + (PX.top + PX.row + PX.bottom) * u];
  // Seen from below: screen x = board y, screen y = board x (treble down).
  const outline = g.outline.map((p) => `${p.y},${p.x}`).join(' ');
  const labelW = (text: string) => (text.length * 5.4 + 6) * u;

  return (
    <svg
      className="top-view bottom-view"
      viewBox={viewBox.join(' ')}
      role="figure"
      aria-label={t('pins.bottomSide')}
      data-testid="bottom-view"
    >
      <polygon className="board" points={outline} />
      {centerline && <line className="centerline" x1={g.start} y1={0} x2={g.end} y2={0} />}
      <text
        className="side-label caption"
        x={x + 12 * u}
        y={-hwMax - 12 * u}
        fontSize={PX.caption * u}
      >
        {t('pins.bottomSide')}
      </text>
      <text className="side-label" x={g.end + 6 * u} y={-hwMax + 4 * u} fontSize={PX.caption * u}>
        {t('view.bass')}
      </text>
      <text className="side-label" x={g.end + 6 * u} y={hwMax} fontSize={PX.caption * u}>
        {t('view.treble')}
      </text>
      {pins.positions.length === 0 ? (
        <text x={(g.start + g.end) / 2} y={rowY} fontSize={font} textAnchor="middle">
          {t('pins.noPins')}
        </text>
      ) : (
        <>
          <text className="unit-note" x={g.end + 6 * u} y={rowY + 18 * u} fontSize={PX.caption * u}>
            {unit}
          </text>
          <line className="hair" x1={0} y1={hwMax + 4 * u} x2={0} y2={rowY + 3 * u} />
        </>
      )}
      {pins.positions.map((pin, i) => {
        const label = m(Math.abs(pin.x));
        const lx = pin.y + r + PX.labelGap * u;
        const lw = labelW(label);
        const lh = 11 * u;
        return (
          <g key={i} className="pin-group" data-testid="bottom-pin">
            <line
              className="hair pin-extension"
              x1={pin.y}
              y1={pin.x + r}
              x2={pin.y}
              y2={rowY - 7 * u}
            />
            {Math.abs(pin.x) > r && (
              <line
                className="on-wood-line"
                x1={pin.y}
                y1={0}
                x2={pin.y}
                y2={pin.x - Math.sign(pin.x) * r}
              />
            )}
            <rect
              className="on-wood-label"
              x={lx}
              y={pin.x - lh / 2}
              width={lw}
              height={lh}
              rx={2 * u}
            />
            <text
              className="on-wood"
              x={lx + lw / 2}
              y={pin.x + 3.1 * u}
              fontSize={font}
              textAnchor="middle"
              data-testid="pin-center-distance"
            >
              {label}
            </text>
            <circle className="pin" cx={pin.y} cy={pin.x} r={r} />
            <text
              x={pin.y}
              y={rowY}
              fontSize={font}
              textAnchor="middle"
              data-testid="pin-nut-distance"
            >
              {m(pin.y)}
            </text>
            <circle className="pin-hit" cx={pin.y} cy={pin.x} r={r + 5 * u} />
          </g>
        );
      })}
    </svg>
  );
}
