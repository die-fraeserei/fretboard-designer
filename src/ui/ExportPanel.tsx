import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { fretboardToDxf } from '../core/export/dxf';
import { exportFilename } from '../core/export/filename';
import { meshToBinaryStl } from '../core/export/stl';
import { buildFretboardMesh } from '../core/mesh/fretboardMesh';
import { buildBacksideProgram, buildFrontsideProgram, type CamResult } from '../core/cam/job';
import { postMasso } from '../core/cam/post/masso';
import type { CamIssue } from '../core/cam/toolpath';
import type { LengthUnit } from '../core/units';
import { camIssueMessage } from './camIssues';
import { downloadFile } from './download';
import { useCamJob } from './useCamJob';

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
  const [camIssues, setCamIssues] = useState<CamIssue[]>([]);
  const job = useCamJob();

  const exportDxf = () =>
    downloadFile(
      exportFilename(params, exportUnit, 'dxf'),
      fretboardToDxf(geometry, exportUnit, job.config),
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

  const exportGcode = (result: CamResult, suffix: string) => {
    if (!result.ok) {
      setCamIssues(result.issues);
      return;
    }
    setCamIssues([]);
    downloadFile(
      exportFilename(params, exportUnit, 'nc', suffix),
      postMasso(result.program, exportUnit),
      'text/plain',
    );
  };
  const build = (builder: typeof buildBacksideProgram): CamResult =>
    job.issues.length > 0
      ? { ok: false, issues: job.issues }
      : builder(params, geometry, { config: job.config });
  const exportBack = () => exportGcode(build(buildBacksideProgram), 'backside');
  const exportFront = () => exportGcode(build(buildFrontsideProgram), 'frontside');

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
        <button type="button" onClick={exportBack}>
          {t('export.gcodeBack')}
        </button>
        <button type="button" onClick={exportFront}>
          {t('export.gcodeFront')}
        </button>
      </div>
      {camIssues.length > 0 && (
        <div role="alert" className="issues">
          <p>{t('cam.title')}</p>
          <ul>
            {camIssues.map((issue) => (
              <li key={issue.code}>{camIssueMessage(issue, unit, t)}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="hint">{t('export.hint')}</p>
      <p className="hint">{t('export.gcodeHint')}</p>
    </section>
  );
}
