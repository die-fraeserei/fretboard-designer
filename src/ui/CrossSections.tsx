import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { profileAt } from '../core/geometry/section';
import { radiusAt } from '../core/geometry/surface';
import { formatMeasure, type LengthUnit } from '../core/units';

interface CrossSectionsProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
}

const STATIONS = ['nut', 'twelfth', 'end'] as const;

/** Layout of one profile in screen pixels (iteration 18), like the measures of the top view. */
const PX = { font: 9, nameFont: 8, top: 34, bottom: 34, side: 40, maxScale: 4.6 };
/** Width of one profile before it is measured (and in tests). */
const DEFAULT_WIDTH_PX = 300;

/**
 * Board profiles (without slots) at the nut, the 12th fret and the board end, at true scale and all
 * with the same scale. Seen from the nut towards the body: treble side on the right. In the style of
 * the top view's measures (iteration 18): the station name small in capitals, the width as a hairline
 * below, the edge thickness beside the board, the crown thickness on the wood and the radius above
 * the crown. The unit is shown once.
 */
export function CrossSections({ params, geometry: g, unit }: CrossSectionsProps) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(DEFAULT_WIDTH_PX);
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // The width of one profile: a third of the list, or all of it when they stack (phones).
    const observer = new ResizeObserver(() => {
      const width = el.firstElementChild?.getBoundingClientRect().width ?? 0;
      if (width > 0) setW(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const m = (v: number) => formatMeasure(v, unit);
  const maxHw = Math.max(...STATIONS.map((k) => g.stations[k].width / 2));
  // Pixels per millimetre, the same for all three; the board and its measures fit the column.
  const k = Math.min(PX.maxScale, (w / 2 - PX.side) / maxHw);
  const base = PX.top + g.maxCrownThickness * k;
  const h = base + PX.bottom;
  const cx = w / 2;

  return (
    <section className="cross-sections" aria-label={t('sections.title')}>
      <h2>{t('sections.title')}</h2>
      <div className="cross-section-list" ref={listRef}>
        {STATIONS.map((key, i) => {
          const st = g.stations[key];
          const hw = st.width / 2;
          const radius = radiusAt(params, st.y);
          const points = profileAt(params, st.y)
            .map((pt) => `${cx + pt.x * k},${base - pt.z * k}`)
            .join(' ');
          const crownTop = base - st.crownThickness * k;
          const mid = (base + crownTop) / 2;
          const edgeTop = base - params.thickness * k;
          const xr = cx + hw * k + 7;
          const yw = base + 13;
          return (
            <figure key={key} data-testid={`section-${key}`}>
              <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t(`geometry.${key}`)}>
                <text className="name" x={12} y={14} fontSize={PX.nameFont}>
                  {t(`geometry.${key}`)}
                </text>
                <polygon className="board" points={points} />
                <text x={cx} y={crownTop - 6} fontSize={PX.font} textAnchor="middle">
                  {radius === null ? t('sections.flat') : `R ${m(radius)}`}
                </text>
                {/* Crown thickness, on the wood: arrows to the top and the bottom, a light label. */}
                {base - crownTop > 16 && (
                  <>
                    <path
                      className="on-wood-line"
                      d={`M${cx},${crownTop + 0.5} V${mid - 6} M${cx},${mid + 6} V${base - 0.5}`}
                    />
                    <path
                      className="on-wood-arrow"
                      d={`M${cx},${crownTop + 0.5} l-1.2,2.6 h2.4 Z M${cx},${base - 0.5} l-1.2,-2.6 h2.4 Z`}
                    />
                  </>
                )}
                <rect
                  className="on-wood-label"
                  x={cx - 10}
                  y={mid - 5}
                  width={20}
                  height={9.5}
                  rx={2}
                />
                <text
                  className="on-wood"
                  x={cx}
                  y={mid + 2.6}
                  fontSize={PX.font * 0.9}
                  textAnchor="middle"
                  data-testid={`crown-${key}`}
                >
                  {m(st.crownThickness)}
                </text>
                {/* Edge thickness beside the board. */}
                <path
                  className="hair"
                  d={`M${xr - 2},${edgeTop} h4 M${xr},${edgeTop} V${base} M${xr - 2},${base} h4`}
                />
                <text x={xr + 4} y={(edgeTop + base) / 2 + 3} fontSize={PX.font}>
                  {m(params.thickness)}
                </text>
                {/* Width below: a hairline with a gap for the number. */}
                <path
                  className="hair"
                  d={`M${cx - hw * k},${yw - 3} v6 M${cx - hw * k},${yw} H${cx - 16} M${cx + 16},${yw} H${cx + hw * k} M${cx + hw * k},${yw - 3} v6`}
                />
                <text
                  x={cx}
                  y={yw + 3}
                  fontSize={PX.font}
                  textAnchor="middle"
                  data-testid={`width-${key}`}
                >
                  {m(st.width)}
                </text>
                {i === STATIONS.length - 1 && (
                  <text
                    className="unit-note"
                    x={w - 6}
                    y={h - 5}
                    fontSize={PX.nameFont}
                    textAnchor="end"
                  >
                    {unit}
                  </text>
                )}
              </svg>
            </figure>
          );
        })}
      </div>
    </section>
  );
}
