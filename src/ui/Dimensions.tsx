import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import { fretMeasures } from '../core/geometry/measures';
import type { FretboardParams } from '../core/params';
import { formatLength, type LengthUnit } from '../core/units';

interface DimensionsProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  unit: LengthUnit;
}

/** "Dimensions" view tab: overview, stations and the measures at every fret. */
export function Dimensions({ params, geometry: g, unit }: DimensionsProps) {
  const { t } = useTranslation();
  const len = (v: number | null) => (v === null ? '–' : formatLength(v, unit));
  const measures = useMemo(
    () => fretMeasures(params, g.frets, g.slots, g.fanned ? g.edgeMarks : null),
    [params, g],
  );

  return (
    <section className="dimensions" aria-label={t('info.title')}>
      <div>
        <h2>{t('info.overview')}</h2>
        <dl className="summary">
          <dt>{t('geometry.length')}</dt>
          <dd data-testid="board-length">{len(g.length)}</dd>
          <dt>{t('geometry.frets')}</dt>
          <dd data-testid="fret-count">{g.frets.length}</dd>
          {g.fanned && (
            <>
              <dt>{t('params.scaleBass')}</dt>
              <dd data-testid="scale-bass">{len(params.scaleBass)}</dd>
              <dt>{t('params.scaleTreble')}</dt>
              <dd data-testid="scale-treble">{len(params.scaleTreble)}</dd>
              <dt>{t('params.perpendicularFret')}</dt>
              <dd data-testid="perpendicular-fret">{params.perpendicularFret}</dd>
            </>
          )}
          <dt>{t('geometry.maxCrownThickness')}</dt>
          <dd data-testid="max-crown">{len(g.maxCrownThickness)}</dd>
        </dl>
      </div>

      <div>
        <h2>{t('info.stations')}</h2>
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
      </div>

      {measures.length > 0 && (
        <div className="frets">
          <h2>{t('info.fretTable')}</h2>
          <div className="table-scroll">
            <table className="fret-table" data-testid="fret-table">
              <thead>
                <tr>
                  <th scope="col">{t('info.fret')}</th>
                  {g.fanned ? (
                    // Fanned frets (iteration 22): the distances along each edge.
                    <>
                      <th scope="col">{t('info.fromNutTreble')}</th>
                      <th scope="col">{t('info.fromNutBass')}</th>
                      <th scope="col">{t('info.fromPreviousTreble')}</th>
                      <th scope="col">{t('info.fromPreviousBass')}</th>
                    </>
                  ) : (
                    <>
                      <th scope="col">{t('info.fromNut')}</th>
                      <th scope="col">{t('info.fromPrevious')}</th>
                    </>
                  )}
                  <th scope="col">{t('geometry.width')}</th>
                  <th scope="col">{t('info.slotLength')}</th>
                  <th scope="col">{t('info.radius')}</th>
                  <th scope="col">{t('geometry.crownThickness')}</th>
                </tr>
              </thead>
              <tbody>
                {measures.map((m) => (
                  <tr key={m.number}>
                    <th scope="row">{m.number}</th>
                    {m.sides ? (
                      <>
                        <td>{len(m.sides.treble.fromNut)}</td>
                        <td>{len(m.sides.bass.fromNut)}</td>
                        <td>{len(m.sides.treble.fromPrevious)}</td>
                        <td>{len(m.sides.bass.fromPrevious)}</td>
                      </>
                    ) : (
                      <>
                        <td>{len(m.fromNut)}</td>
                        <td>{len(m.fromPrevious)}</td>
                      </>
                    )}
                    <td>{len(m.width)}</td>
                    <td>{len(m.slotLength)}</td>
                    <td>{m.radius === null ? t('info.flat') : len(m.radius)}</td>
                    <td>{len(m.crownThickness)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
