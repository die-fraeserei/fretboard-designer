import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { computeFretboard } from '../core/fretboard';
import {
  DEFAULT_PRESET,
  isPresetId,
  paramsFromPreset,
  presetIds,
  type PresetId,
} from '../core/presets';
import { formatLength } from '../core/units';

/** Temporary (iteration 1) view: pick a preset and inspect the computed geometry. */
export function GeometryDebug() {
  const { t } = useTranslation();
  const [presetId, setPresetId] = useState<PresetId>(DEFAULT_PRESET);
  const result = useMemo(() => computeFretboard(paramsFromPreset(presetId)), [presetId]);
  const mm = (v: number) => formatLength(v, 'mm');

  return (
    <section className="geometry-debug">
      <label>
        {t('presets.label')}{' '}
        <select
          value={presetId}
          onChange={(e) => isPresetId(e.target.value) && setPresetId(e.target.value)}
        >
          {presetIds.map((id) => (
            <option key={id} value={id}>
              {t(`presets.${id}`)}
            </option>
          ))}
        </select>
      </label>

      {result.ok ? (
        <>
          <dl className="summary">
            <dt>{t('geometry.length')}</dt>
            <dd data-testid="board-length">{mm(result.geometry.length)}</dd>
            <dt>{t('geometry.frets')}</dt>
            <dd data-testid="fret-count">{result.geometry.frets.length}</dd>
            <dt>{t('geometry.slots')}</dt>
            <dd>{result.geometry.slots.length}</dd>
            <dt>{t('geometry.maxCrownThickness')}</dt>
            <dd data-testid="max-crown">{mm(result.geometry.maxCrownThickness)}</dd>
          </dl>
          <table>
            <thead>
              <tr>
                <th />
                <th>{t('geometry.width')}</th>
                <th>{t('geometry.crownThickness')}</th>
              </tr>
            </thead>
            <tbody>
              {(['nut', 'twelfth', 'end'] as const).map((k) => (
                <tr key={k}>
                  <th>
                    {t(`geometry.${k}`)} ({mm(result.geometry.stations[k].y)})
                  </th>
                  <td>{mm(result.geometry.stations[k].width)}</td>
                  <td>{mm(result.geometry.stations[k].crownThickness)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details>
            <summary>{t('geometry.rawData')}</summary>
            <pre>{JSON.stringify(result, null, 2)}</pre>
          </details>
        </>
      ) : (
        <div role="alert">
          {t('geometry.invalid')}
          <ul>
            {result.issues.map((i) => (
              <li key={`${i.field}-${i.code}`}>
                {t(`params.${i.field}`)}: {t(`validation.${i.code}`, i.values ?? {})}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
