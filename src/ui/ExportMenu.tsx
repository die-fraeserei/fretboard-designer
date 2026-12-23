import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardResult } from '../core/fretboard';
import { fixturePinsToDxf, fretboardToDxf, jigToDxf } from '../core/export/dxf';
import { boardPins, meshHoles } from '../core/pins';
import { exportFilename } from '../core/export/filename';
import { createZip } from '../core/export/zip';
import { meshToBinaryStl } from '../core/export/stl';
import { buildFretboardMesh } from '../core/mesh/fretboardMesh';
import { buildBacksideProgram, buildFrontsideProgram, type CamResult } from '../core/cam/job';
import { buildJigProgram } from '../core/cam/jig';
import { buildSideDotProgram } from '../core/cam/sideDots';
import { hammerFiles } from '../core/cam/post/hammer';
import { postMasso } from '../core/cam/post/masso';
import type { CamIssue } from '../core/cam/toolpath';
import { formatLength, type LengthUnit } from '../core/units';
import { camIssueMessage } from './camIssues';
import { downloadFile } from './download';
import { PresetDialog } from './PresetDialog';
import { useCamJob } from './useCamJob';
import { useMenu } from './useMenu';
import { useDisplayStore } from '../state/displayStore';

const UNITS: LengthUnit[] = ['mm', 'in'];
/** G-code dialects (iteration 21): MASSO, or the Felder Hammer HNC with its Eding CNC control. */
const MACHINES = ['masso', 'hammer'] as const;
type Machine = (typeof MACHINES)[number];

interface ExportMenuProps {
  result: FretboardResult;
  /** Display unit; the export unit follows it unless changed in the menu. */
  unit: LengthUnit;
}

/**
 * "Export" dropdown in the header (docs/design.md §3.2): the export unit and the machine, then the
 * CAD files, the G-code programs and the current parameters as a preset (iteration 13). For the
 * Hammer HNC each side is a .zip with one .cnc file per tool (iteration 21). Files are generated on click, entirely in the browser. A
 * G-code export that fails keeps the menu open and shows why.
 */
export function ExportMenu({ result, unit }: ExportMenuProps) {
  const { t } = useTranslation();
  const { open, close, wrapRef, buttonProps, menuProps } = useMenu({ focusFirst: true });
  const job = useCamJob(
    result.ok ? result.params : undefined,
    result.ok ? result.geometry : undefined,
  );
  // The DXF contains the reference elements switched on in the top view (iteration 15).
  const display = useDisplayStore((s) => s.display);
  // The export unit follows the display unit; a choice in the menu holds until the display unit
  // changes again (state adjusted during rendering, see react.dev "You might not need an effect").
  const [exportUnit, setExportUnit] = useState<LengthUnit>(unit);
  const [displayUnit, setDisplayUnit] = useState<LengthUnit>(unit);
  if (unit !== displayUnit) {
    setDisplayUnit(unit);
    setExportUnit(unit);
  }
  const [machine, setMachine] = useState<Machine>('masso');
  const [camIssues, setCamIssues] = useState<CamIssue[]>([]);
  const [presetOpen, setPresetOpen] = useState(false);

  if (!result.ok) {
    return (
      <button type="button" className="header-button primary" disabled title={t('export.invalid')}>
        <DownloadIcon />
        <span>{t('export.title')}</span>
      </button>
    );
  }
  const { params, geometry } = result;

  const done = () => {
    setCamIssues([]);
    close();
  };
  const exportDxf = () => {
    downloadFile(
      exportFilename(params, exportUnit, 'dxf'),
      fretboardToDxf(geometry, exportUnit, job.config, display),
      'application/dxf',
    );
    done();
  };
  const exportStl = () => {
    const name = exportFilename(params, exportUnit, 'stl');
    // The pin holes are part of the mesh, as in the 3D view (iteration 19).
    const holes = meshHoles(boardPins(geometry, job.config));
    downloadFile(
      name,
      meshToBinaryStl(buildFretboardMesh(params, { holes }), exportUnit, name),
      'model/stl',
    );
    done();
  };
  // Own pin positions (iteration 19): the hole pattern to drill into the fixture.
  const customPins = job.config.pins.pinMode === 'pairs' || job.config.pins.pinMode === 'free';
  const exportFixturePins = () => {
    downloadFile(
      exportFilename(params, exportUnit, 'dxf', 'fixture-pins'),
      fixturePinsToDxf(geometry, exportUnit, job.config),
      'application/dxf',
    );
    done();
  };
  // The glue-up drilling jig (iteration 23): for every pin mode with holes.
  const withPins = boardPins(geometry, job.config).positions.length > 0;
  const exportJigDxf = () => {
    downloadFile(
      exportFilename(params, exportUnit, 'dxf', 'drilling-jig'),
      jigToDxf(geometry, exportUnit, job.config),
      'application/dxf',
    );
    done();
  };
  // Side dots (iteration 24): their own setup, independent of the job (fixture, blank, pins).
  const withSideDots = geometry.sideDots.length > 0;
  const exportGcode = (
    builder: typeof buildBacksideProgram,
    side: 'back' | 'front' | 'jig' | 'side',
  ) => {
    const built: CamResult =
      job.issues.length > 0 && side !== 'side'
        ? { ok: false, issues: job.issues }
        : builder(params, geometry, { config: job.config });
    if (!built.ok) {
      setCamIssues(built.issues);
      return;
    }
    const suffix = {
      back: 'backside',
      front: 'frontside',
      jig: 'drilling-jig',
      side: 'side-dots',
    }[side];
    if (machine === 'hammer') {
      const files = hammerFiles(built.program, side, exportUnit);
      downloadFile(
        exportFilename(params, exportUnit, 'zip', `${suffix}-hammer`),
        createZip(files.map((f) => ({ name: f.name, data: f.text }))),
        'application/zip',
      );
    } else {
      downloadFile(
        exportFilename(params, exportUnit, 'nc', suffix),
        postMasso(built.program, exportUnit),
        'text/plain',
      );
    }
    done();
  };
  const gcodeExt = machine === 'hammer' ? '.zip' : '.nc';
  const gcodeHint = t(machine === 'hammer' ? 'export.gcodeHintHammer' : 'export.gcodeHint');

  const item = (label: string, ext: string, hint: string, onClick: () => void) => (
    <button type="button" role="menuitem" tabIndex={-1} title={hint} onClick={onClick}>
      <span>{label}</span>
      <span className="ext" aria-hidden="true">
        {ext}
      </span>
    </button>
  );

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button {...buttonProps} type="button" className="header-button primary">
        <DownloadIcon />
        <span>{t('export.title')}</span>
        <span className="caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="menu export-menu" aria-label={t('export.title')} {...menuProps}>
          <div className="menu-unit" role="group" aria-label={t('export.unit')}>
            <span aria-hidden="true">{t('export.unit')}</span>
            <span className="segmented">
              {UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  role="menuitemradio"
                  aria-checked={exportUnit === u}
                  tabIndex={-1}
                  onClick={() => setExportUnit(u)}
                >
                  {t(`units.${u}`)}
                </button>
              ))}
            </span>
          </div>
          <div className="menu-unit" role="group" aria-label={t('export.machine')}>
            <span aria-hidden="true">{t('export.machine')}</span>
            <span className="segmented">
              {MACHINES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="menuitemradio"
                  aria-checked={machine === m}
                  tabIndex={-1}
                  onClick={() => setMachine(m)}
                >
                  {t(`export.machines.${m}`)}
                </button>
              ))}
            </span>
          </div>
          <div role="group" aria-labelledby="export-cad">
            <div className="menu-group" id="export-cad">
              {t('export.cad')}
            </div>
            {item(t('export.dxf'), '.dxf', t('export.dxfHint'), exportDxf)}
            {item(t('export.stl'), '.stl', t('export.stlHint'), exportStl)}
            {customPins &&
              item(t('export.fixturePins'), '.dxf', t('export.fixturePinsHint'), exportFixturePins)}
            {withPins && item(t('export.jigDxf'), '.dxf', t('export.jigDxfHint'), exportJigDxf)}
          </div>
          <div role="group" aria-labelledby="export-gcode">
            <div className="menu-group" id="export-gcode">
              {t('export.gcode', { machine: t(`export.machines.${machine}`) })}
            </div>
            {item(t('export.gcodeBack'), gcodeExt, gcodeHint, () =>
              exportGcode(buildBacksideProgram, 'back'),
            )}
            {item(t('export.gcodeFront'), gcodeExt, gcodeHint, () =>
              exportGcode(buildFrontsideProgram, 'front'),
            )}
            {withPins &&
              item(
                t('export.jigGcode'),
                gcodeExt,
                t('export.jigGcodeHint', {
                  thickness: formatLength(job.config.jig.thickness, exportUnit),
                }),
                () => exportGcode(buildJigProgram, 'jig'),
              )}
            {withSideDots &&
              item(t('export.sideDotGcode'), gcodeExt, t('export.sideDotGcodeHint'), () =>
                exportGcode(buildSideDotProgram, 'side'),
              )}
          </div>
          <div role="group" aria-labelledby="export-design">
            <div className="menu-group" id="export-design">
              {t('export.design')}
            </div>
            {item(t('export.preset'), '.json', t('export.presetHint'), () => {
              done();
              setPresetOpen(true);
            })}
          </div>
          <p className="menu-note">
            {t(machine === 'hammer' ? 'export.gcodeNoteHammer' : 'export.gcodeNote')}
          </p>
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
        </div>
      )}
      {presetOpen && (
        <PresetDialog
          params={params}
          onClose={() => {
            setPresetOpen(false);
            buttonProps.ref.current?.focus();
          }}
        />
      )}
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
