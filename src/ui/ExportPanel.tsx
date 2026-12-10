import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { fretboardToDxf } from '../core/export/dxf';
import { exportFilename } from '../core/export/filename';
import { meshToBinaryStl } from '../core/export/stl';
import { buildFretboardMesh } from '../core/mesh/fretboardMesh';
import type { LengthUnit } from '../core/units';
import { downloadFile } from './download';

interface ExportPanelProps {
  params: FretboardParams;
  geometry: FretboardGeometry;
  /** Display unit; used as the initial export unit. */
  unit: LengthUnit;
}

const UNITS: LengthUnit[] = ['mm', 'in'];

/** CAD exports. Files are generated on click, entirely in the browser. */
export function ExportPanel({ params, geometry, unit }: ExportPanelProps) {
  const { t } = useTranslation();
  const [exportUnit, setExportUnit] = useState<LengthUnit>(unit);

  const exportDxf = () =>
    downloadFile(
      exportFilename(params, exportUnit, 'dxf'),
      fretboardToDxf(geometry, exportUnit),
      'application/dxf',
    );
  const exportStl = () =>
    downloadFile(
      exportFilename(params, exportUnit, 'stl'),
      meshToBinaryStl(
        buildFretboardMesh(params),
        exportUnit,
        exportFilename(params, exportUnit, 'stl'),
      ),
      'model/stl',
    );

  return (
    <section className="export-panel" aria-label={t('export.title')}>
      <h2>{t('export.title')}</h2>
      <div className="export-row">
        <fieldset className="unit-toggle">
          <legend>{t('export.unit')}</legend>
          {UNITS.map((u) => (
            <label key={u}>
              <input
                type="radio"
                name="export-unit"
                value={u}
                checked={exportUnit === u}
                onChange={() => setExportUnit(u)}
              />
              {t(`units.${u}`)}
            </label>
          ))}
        </fieldset>
        <button type="button" onClick={exportDxf}>
          {t('export.dxf')}
        </button>
        <button type="button" onClick={exportStl}>
          {t('export.stl')}
        </button>
      </div>
      <p className="hint">{t('export.hint')}</p>
    </section>
  );
}
