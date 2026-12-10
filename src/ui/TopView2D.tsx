import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import { formatLength, type LengthUnit } from '../core/units';

interface TopView2DProps {
  geometry: FretboardGeometry;
  unit: LengthUnit;
}

const MARGIN = { left: 16, right: 16, top: 8, bottom: 22 };
const FONT = 3.2;

/**
 * Top view (seen from +Z), drawn in board millimetres. The board lies horizontally: nut on the left,
 * board Y → screen right, board X (treble side) → screen up. Board coordinates are mapped into the
 * screen by the group transform, so all geometry is drawn in the same coordinates as the core uses.
 */
export function TopView2D({ geometry: g, unit }: TopView2DProps) {
  const { t } = useTranslation();
  const hwMax = Math.max(g.stations.nut.width, g.stations.end.width) / 2;
  const viewBox = [
    -MARGIN.left,
    -hwMax - MARGIN.top,
    g.length + MARGIN.left + MARGIN.right,
    2 * hwMax + MARGIN.top + MARGIN.bottom,
  ].join(' ');
  const outline = g.outline.map((p) => `${p.x},${p.y}`).join(' ');
  const dimY = hwMax + 15; // screen y of the length dimension line

  return (
    <svg
      className="top-view"
      viewBox={viewBox}
      role="img"
      aria-label={t('view.topViewLabel')}
      data-testid="top-view"
    >
      {/* Board coordinates: screen x = board y, screen y = −board x. */}
      <g transform="matrix(0,-1,1,0,0,0)">
        <polygon className="board" points={outline} data-testid="board-outline" />
        <line className="centerline" x1={0} y1={0} x2={0} y2={g.length} />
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
        {([g.strings.bass, g.strings.treble] as const).map((s, i) => (
          <line
            key={i}
            className="string"
            data-testid="string"
            x1={s.a.x}
            y1={s.a.y}
            x2={s.b.x}
            y2={s.b.y}
          />
        ))}
      </g>

      {/* Annotations in screen coordinates. */}
      {g.frets.map((f) => (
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
      <g className="dimension">
        <line x1={0} y1={dimY} x2={g.length} y2={dimY} />
        <line x1={0} y1={dimY - 2} x2={0} y2={dimY + 2} />
        <line x1={g.length} y1={dimY - 2} x2={g.length} y2={dimY + 2} />
        <text
          x={g.length / 2}
          y={dimY - 1.5}
          fontSize={FONT}
          textAnchor="middle"
          data-testid="dim-length"
        >
          {formatLength(g.length, unit)}
        </text>
        <text
          x={-7}
          y={0}
          fontSize={FONT}
          textAnchor="middle"
          transform="rotate(-90 -7 0)"
          data-testid="dim-width-nut"
        >
          {formatLength(g.stations.nut.width, unit)}
        </text>
        <text
          x={g.length + 6}
          y={0}
          fontSize={FONT}
          textAnchor="middle"
          transform={`rotate(-90 ${g.length + 6} 0)`}
          data-testid="dim-width-end"
        >
          {formatLength(g.stations.end.width, unit)}
        </text>
      </g>
      <text x={-MARGIN.left + 1} y={-hwMax - 2} fontSize={FONT * 0.8} className="side-label">
        {t('view.treble')}
      </text>
      <text x={-MARGIN.left + 1} y={hwMax + 5} fontSize={FONT * 0.8} className="side-label">
        {t('view.bass')}
      </text>
    </svg>
  );
}
