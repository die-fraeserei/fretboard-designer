import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { profileAt } from '../core/geometry/section';
import { formatLength, type LengthUnit } from '../core/units';

interface CrossSectionsProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
}

const STATIONS = ['nut', 'twelfth', 'end'] as const;

/**
 * Board profiles (without slots) at the nut, the 12th fret and the board end, at true scale, all drawn
 * with the same scale so they can be compared. Seen from the nut towards the body: treble side on the right.
 */
export function CrossSections({ params, geometry: g, unit }: CrossSectionsProps) {
  const { t } = useTranslation();
  const maxHw = Math.max(...STATIONS.map((k) => g.stations[k].width / 2));
  const maxZ = g.maxCrownThickness;
  const pad = 2;
  const labelSpace = 9;
  const viewBox = [-maxHw - pad, -maxZ - pad, 2 * (maxHw + pad), maxZ + 2 * pad + labelSpace].join(
    ' ',
  );

  return (
    <section className="cross-sections" aria-label={t('sections.title')}>
      <h2>{t('sections.title')}</h2>
      <div className="cross-section-list">
        {STATIONS.map((k) => {
          const st = g.stations[k];
          // SVG y points down: draw z as −y.
          const points = profileAt(params, st.y)
            .map((pt) => `${pt.x},${-pt.z}`)
            .join(' ');
          return (
            <figure key={k} data-testid={`section-${k}`}>
              <svg viewBox={viewBox} role="img" aria-label={t(`geometry.${k}`)}>
                <polygon className="board" points={points} />
                <line className="centerline" x1={0} y1={pad} x2={0} y2={-maxZ - pad} />
                <text x={0} y={labelSpace - 1} fontSize={3} textAnchor="middle">
                  {t('sections.crown')}: {formatLength(st.crownThickness, unit)}
                </text>
              </svg>
              <figcaption>
                {t(`geometry.${k}`)} · {t('geometry.width')} {formatLength(st.width, unit)} ·{' '}
                {t('sections.edge')} {formatLength(params.thickness, unit)}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </section>
  );
}
