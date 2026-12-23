import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDesignStore } from '../state/designStore';
import type { FretboardGeometry } from '../core/fretboard';
import type { FretboardParams } from '../core/params';
import { camConfigFor } from '../core/jobParams';
import {
  boardPins,
  effectivePinMode,
  MAX_PINS,
  PIN_MODES,
  pinSlotWarnings,
  validatePins,
  MAX_GRID_PINS,
  MIN_GRID_PINS,
  type PinField,
  type PinMode,
} from '../core/pins';
import { formatInputValue, formatLength, parseInputValue, type LengthUnit } from '../core/units';
import { messagesByField } from './issues';
import { NumberField } from './NumberField';
import { HelpButton } from './help/HelpButton';
import { Section } from './Section';

interface PinSectionProps {
  unit: LengthUnit;
  /** The valid board (resolved params and geometry); pins are checked only on a valid board. */
  board: { params: FretboardParams; geometry: FretboardGeometry } | null;
  /** Shown in the advanced view; also shown while a pin setting has an error. */
  advanced: boolean;
}

/**
 * Index pins (iteration 19, mockup variant B): the mode, the hole depth, the two fret pairs or a
 * table of free positions, and a note on the fixture holes. The grid points of the Grid mode
 * (iteration 23) are picked in the Fixture tab.
 */
export function PinSection({ unit, board, advanced }: PinSectionProps) {
  const { t } = useTranslation();
  const job = useDesignStore((s) => s.job);
  const setPins = useDesignStore((s) => s.setPins);
  const setPinCount = useDesignStore((s) => s.setPinCount);
  // Fanned frets (iteration 22): no fret pairs or free positions; the grid works (iteration 23).
  const multiscale = useDesignStore((s) => s.params.multiscale);
  const unavailable = (m: string) => multiscale && (m === 'pairs' || m === 'free');
  const config = camConfigFor(job);
  const issues = board ? validatePins(job, board.params, board.geometry, config) : [];
  const errors = messagesByField(issues, unit, t) as Partial<Record<PinField, string[]>>;
  const warnings =
    board && job.pinMode !== 'none'
      ? pinSlotWarnings(board.params, board.geometry, boardPins(board.geometry, config))
      : [];
  if (!advanced && issues.length === 0) return null;

  const mode = multiscale ? effectivePinMode(job.pinMode, { fanned: true }) : job.pinMode;
  const count = board ? boardPins(board.geometry, config).positions.length : 0;
  const summary =
    mode === 'none'
      ? t('pins.mode.none')
      : `${t(`pins.mode.${mode}`)} · ${t('pins.count', { count })} · ${formatInputValue(job.pinDepth, unit)} ${unit}`;
  const note =
    mode === 'none'
      ? t('pins.note.none')
      : mode === 'default'
        ? t(multiscale ? 'pins.note.multiscale' : 'pins.note.default', {
            diameter: formatLength(config.fixture.indexPins.diameter, unit),
          })
        : mode === 'grid'
          ? t('pins.note.grid', {
              count: job.pinGrid.length,
              min: MIN_GRID_PINS,
              max: MAX_GRID_PINS,
              diameter: formatLength(config.fixture.pinGrid.pinDiameter, unit),
              tool: config.fixture.pinGrid.toolNumber,
            })
          : t('pins.note.custom');
  // In the Grid mode the problems of the picked points are listed below the note.
  const gridErrors =
    mode === 'grid'
      ? Object.entries(errors)
          .filter(([field]) => field === 'pinGrid' || /^pin\d+$/.test(field))
          .flatMap(([field, messages = []]) =>
            field === 'pinGrid'
              ? messages
              : messages.map((m) =>
                  t('pins.gridPinError', { n: Number(field.slice(3)) + 1, message: m }),
                ),
          )
      : [];
  const fieldErrors = (field: PinField) => errors[field] ?? [];

  return (
    <Section
      id="pins"
      title={t('panel.pins')}
      defaultOpen={false}
      summary={summary}
      forceOpen={issues.length > 0}
    >
      {/* A select since the Grid mode (iteration 23): five segments do not fit the panel. */}
      <div className="field framed full">
        <div className="field-head">
          <label htmlFor="pin-mode">{t('pins.modeLabel')}</label>
          <HelpButton topic="pinMode" label={t('pins.modeLabel')} />
        </div>
        <select
          id="pin-mode"
          data-testid="pin-mode"
          value={mode}
          onChange={(e) => setPins({ pinMode: e.target.value as PinMode })}
        >
          {PIN_MODES.map((m) => (
            <option key={m} value={m} disabled={unavailable(m)}>
              {t(`pins.mode.${m}`)}
            </option>
          ))}
        </select>
      </div>

      {mode === 'free' && (
        <NumberField
          label={t('pins.countLabel')}
          value={job.pinPositions.length}
          kind="count"
          unit={unit}
          testId="pin-count"
          help="pinPositions"
          onChange={(n) => setPinCount(Math.min(MAX_PINS, n))}
        />
      )}
      {mode !== 'none' && (
        <NumberField
          label={t('job.pinDepth')}
          value={job.pinDepth}
          kind="length"
          unit={unit}
          testId="pin-depth"
          help="pinDepth"
          errors={fieldErrors('pinDepth')}
          onChange={(v) => setPins({ pinDepth: v })}
        />
      )}

      {mode === 'pairs' &&
        job.pinPairs.map((pair, i) => {
          const update = (change: Partial<typeof pair>) =>
            setPins({
              pinPairs: job.pinPairs.map((p, k) => (k === i ? { ...p, ...change } : p)),
            });
          const pairErrors = fieldErrors(`pinPair${i}`);
          return (
            <div key={i} className="pin-pair full" data-testid={`pin-pair-${i}`}>
              <div className="group-head">{t('pins.pair', { n: i + 1 })}</div>
              <div className="pin-pair-fields">
                <div className="field framed" data-invalid={pairErrors.length > 0 || undefined}>
                  <div className="field-head">
                    <label>{t('pins.between')}</label>
                    <HelpButton topic="pinPairs" label={t('pins.between')} />
                  </div>
                  <div className="field-row frets-in">
                    <CellInput
                      value={pair.fretA}
                      kind="count"
                      unit={unit}
                      label={t('pins.fretA', { n: i + 1 })}
                      testId={`pin-pair-${i}-a`}
                      onChange={(v) => update({ fretA: v })}
                    />
                    <span>{t('pins.and')}</span>
                    <CellInput
                      value={pair.fretB}
                      kind="count"
                      unit={unit}
                      label={t('pins.fretB', { n: i + 1 })}
                      testId={`pin-pair-${i}-b`}
                      onChange={(v) => update({ fretB: v })}
                    />
                  </div>
                </div>
                <div className="field framed" data-invalid={pairErrors.length > 0 || undefined}>
                  <div className="field-head">
                    <label>{t('pins.distance')}</label>
                  </div>
                  <div className="field-row">
                    <CellInput
                      value={pair.distance}
                      kind="length"
                      unit={unit}
                      label={t('pins.pairDistance', { n: i + 1 })}
                      testId={`pin-pair-${i}-distance`}
                      onChange={(v) => update({ distance: v })}
                    />
                    <span className="unit">{unit}</span>
                  </div>
                </div>
              </div>
              {pairErrors.length > 0 && (
                <div className="field-error" role="alert">
                  {pairErrors.join(' ')}
                </div>
              )}
            </div>
          );
        })}

      {mode === 'free' && (
        <div className="pin-table full" role="table" aria-label={t('pins.tableLabel')}>
          <div className="pin-row head" role="row">
            <span role="columnheader" />
            <span role="columnheader">{t('pins.fromNut')}</span>
            <span role="columnheader">{t('pins.fromCenter')}</span>
          </div>
          {job.pinPositions.map((pin, i) => {
            const update = (change: Partial<typeof pin>) =>
              setPins({
                pinPositions: job.pinPositions.map((p, k) => (k === i ? { ...p, ...change } : p)),
              });
            const rowErrors = fieldErrors(`pin${i}`);
            return (
              <div key={i} className="pin-row-wrap" role="rowgroup">
                <div
                  className="pin-row"
                  role="row"
                  data-invalid={rowErrors.length > 0 || undefined}
                >
                  <span className="num" role="cell">
                    {i + 1}
                  </span>
                  <span className="cell" role="cell">
                    <CellInput
                      value={pin.y}
                      kind="length"
                      unit={unit}
                      label={t('pins.pinFromNut', { n: i + 1 })}
                      testId={`pin-${i}-y`}
                      onChange={(v) => update({ y: v })}
                    />
                    <span>{unit}</span>
                  </span>
                  <span className="cell" role="cell">
                    <CellInput
                      value={pin.x}
                      kind="length"
                      unit={unit}
                      label={t('pins.pinFromCenter', { n: i + 1 })}
                      testId={`pin-${i}-x`}
                      onChange={(v) => update({ x: v })}
                    />
                    <span>{unit}</span>
                  </span>
                </div>
                {rowErrors.length > 0 && (
                  <div className="field-error" role="alert">
                    {rowErrors.join(' ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="mode-note full" data-testid="pin-note">
        {note}
      </p>
      {gridErrors.length > 0 && (
        <div className="field-error full" role="alert" data-testid="pin-grid-errors">
          {gridErrors.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}
      {warnings.map((w) => (
        <p key={`${w.pin}-${w.fret}`} className="pin-warning full" role="status">
          {w.wood <= 0
            ? t('pins.warning.hit', { pin: w.pin + 1, fret: w.fret })
            : t('pins.warning.thin', {
                pin: w.pin + 1,
                fret: w.fret,
                wood: formatLength(w.wood, unit),
              })}
        </p>
      ))}
    </Section>
  );
}

/**
 * A bare number input for table cells and the fret pairs, with the same editing behaviour as
 * `NumberField`: the raw text is kept while focused, every parseable keystroke updates the model.
 */
function CellInput({
  value,
  kind,
  unit,
  label,
  testId,
  onChange,
}: {
  value: number;
  kind: 'length' | 'count';
  unit: LengthUnit;
  label: string;
  testId: string;
  onChange: (value: number) => void;
}) {
  const [editText, setEditText] = useState<string | null>(null);
  const displayUnit: LengthUnit = kind === 'length' ? unit : 'mm';
  const formatted = formatInputValue(value, displayUnit);
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      data-testid={testId}
      value={editText ?? formatted}
      onFocus={() => setEditText(formatted)}
      onBlur={() => setEditText(null)}
      onChange={(e) => {
        setEditText(e.target.value);
        const v = parseInputValue(e.target.value, displayUnit);
        if (v !== null) onChange(v);
      }}
    />
  );
}
