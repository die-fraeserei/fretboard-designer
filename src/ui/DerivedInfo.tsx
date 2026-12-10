import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import { formatLength, type LengthUnit } from '../core/units';

export function DerivedInfo({
  geometry: g,
  unit,
}: {
  geometry: FretboardGeometry;
  unit: LengthUnit;
}) {
  const { t } = useTranslation();
  const len = (v: number) => formatLength(v, unit);

  return (
    <section className="derived-info" aria-label={t('info.title')}>
      <h2>{t('info.title')}</h2>
      <dl className="summary">
        <dt>{t('geometry.length')}</dt>
        <dd data-testid="board-length">{len(g.length)}</dd>
        <dt>{t('geometry.frets')}</dt>
        <dd data-testid="fret-count">{g.frets.length}</dd>
        <dt>{t('geometry.maxCrownThickness')}</dt>
        <dd data-testid="max-crown">{len(g.maxCrownThickness)}</dd>
      </dl>

      <table className="stations">
        <thead>
          <tr>
            <th scope="col">{t('info.station')}</th>
            <th scope="col">{t('info.position')}</th>
            <th scope="col">{t('geometry.width')}</th>
            <th scope="col">{t('geometry.crownThickness')}</th>
          </tr>
        </thead>
        <tbody>
          {(['nut', 'twelfth', 'end'] as const).map((k) => (
            <tr key={k}>
              <th scope="row">{t(`geometry.${k}`)}</th>
              <td>{len(g.stations[k].y)}</td>
              <td>{len(g.stations[k].width)}</td>
              <td>{len(g.stations[k].crownThickness)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <details>
        <summary>{t('info.fretTable')}</summary>
        <table className="fret-table" data-testid="fret-table">
          <thead>
            <tr>
              <th scope="col">{t('info.fret')}</th>
              <th scope="col">{t('info.fromNut')}</th>
              <th scope="col">{t('info.fromPrevious')}</th>
              <th scope="col">{t('info.slotLength')}</th>
            </tr>
          </thead>
          <tbody>
            {g.frets.map((f, i) => {
              const slot = g.slots[i];
              return (
                <tr key={f.number}>
                  <th scope="row">{f.number}</th>
                  <td>{len(f.y)}</td>
                  <td>{len(f.y - (i === 0 ? 0 : g.frets[i - 1]!.y))}</td>
                  <td>{slot ? len(slot.xMax - slot.xMin) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </section>
  );
}
