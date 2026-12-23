import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { FretboardParams, ParamKey, ValidationIssue } from '../core/params';
import { isPresetId, presetIds, presetLabel } from '../core/presets';
import { currentPresetId, isModified, useDesignStore } from '../state/designStore';
import { usePanelStore } from '../state/panelStore';
import { CheckboxField } from './CheckboxField';
import { messagesByField } from './issues';
import { FIXTURES, MATERIALS } from '../config/cam';
import { JOB_LENGTH_KEYS, validateJob, type JobLengthKey } from '../core/jobParams';
import { NumberField } from './NumberField';
import { PinSection } from './PinSection';
import { SideDotSection } from './SideDotSection';
import type { FretboardGeometry } from '../core/fretboard';
import { HelpButton } from './help/HelpButton';
import { Section } from './Section';
import { formatInputValue } from '../core/units';
import {
  matchingStringSet,
  STRING_SET_CATEGORIES,
  stringSetLabel,
  stringSetsFor,
} from '../config/stringSets';
import { STRING_SPACINGS, WIDTH_MODES, type StringSpacing, type WidthMode } from '../core/params';

/** Numeric parameters with their own field (the string count has its own handler). */
type NumericKey = Exclude<
  {
    [K in ParamKey]: NonNullable<FretboardParams[K]> extends number ? K : never;
  }[ParamKey],
  'stringCount'
>;

interface ParameterPanelProps {
  issues: ValidationIssue[];
  /** Max. crown thickness of the (valid) board, to check the blank thickness; null if invalid. */
  maxCrownThickness?: number | null;
  /** The valid board (resolved params and geometry), to check the index pins; null if invalid. */
  board?: { params: FretboardParams; geometry: FretboardGeometry } | null;
}

export function ParameterPanel({
  issues,
  maxCrownThickness = null,
  board = null,
}: ParameterPanelProps) {
  const { t, i18n } = useTranslation();
  const { params, unit, job, setParam, setFlat, applyPreset } = useDesignStore();
  const { setJobValue, setFixture, setMaterial } = useDesignStore();
  const { setStringCount, applyStringSet, setGauge, setWidthMode } = useDesignStore();
  const setMultiscale = useDesignStore((s) => s.setMultiscale);
  const stringSet = matchingStringSet(params.stringGauges);
  const setsForCount = stringSetsFor(params.stringCount);
  const jobErrors = messagesByField(validateJob(job, maxCrownThickness), unit, t);
  const errors = messagesByField(issues, unit, t);
  const presetId = currentPresetId(params);
  const advanced = usePanelStore((s) => s.advanced);
  const setAdvanced = usePanelStore((s) => s.setAdvanced);
  const flat = params.radiusAtNut === null && params.radiusAt12 === null;

  const num = (key: NumericKey, kind: 'length' | 'count' = 'length', wide = false) => {
    const value = params[key];
    if (value === null) return null;
    return (
      <NumberField
        key={key}
        testId={`param-${key}`}
        label={t(`params.${key}`)}
        value={value}
        kind={kind}
        unit={unit}
        wide={wide}
        help={key}
        errors={errors[key]}
        onChange={(v) => setParam(key, v)}
      />
    );
  };
  const jobNum = (key: JobLengthKey) => (
    <NumberField
      key={key}
      testId={`job-${key}`}
      label={t(`job.${key}`)}
      value={job[key]}
      kind="length"
      unit={unit}
      help={key}
      errors={jobErrors[key]}
      onChange={(v) => setJobValue(key, v)}
    />
  );
  const hasError = (...keys: ParamKey[]) => keys.some((k) => (errors[k]?.length ?? 0) > 0);
  /** Advanced parameters (iteration 18) are shown when switched on, or while one has an error. */
  const showAdvanced = (...keys: ParamKey[]) => advanced || hasError(...keys);
  const slotKeys: ParamKey[] = [
    'fretless',
    'fretSlotWidth',
    'fretSlotDepth',
    'fretLineWidth',
    'fretLineDepth',
    'bindingWidth',
  ];
  const nutKeys: ParamKey[] = [
    'zeroFretNutDistance',
    'zeroFretSlotDepth',
    'nutSlotWidth',
    'nutSlotDepth',
    'nutSlotExtension',
  ];
  const widthsAdvanced = showAdvanced(
    'edgeToBassString',
    'edgeToTrebleString',
    'stringCount',
    'stringGauges',
  );
  const jobHasErrors = Object.keys(jobErrors).length > 0;
  const slotSummary = params.fretless
    ? params.fretLines
      ? `${t('params.fretLines')}`
      : t('params.fretless')
    : `${formatInputValue(params.fretSlotWidth, unit)} × ${formatInputValue(params.fretSlotDepth, unit)} ${unit}`;
  const zeroFret = params.zeroFret && !params.fretless;
  const nutSummary =
    [zeroFret && t('params.zeroFret'), params.nutSlot && t('params.nutSlot')]
      .filter(Boolean)
      .join(' · ') || t('panel.nutPlain');

  return (
    <form
      className="parameter-panel"
      onSubmit={(e) => e.preventDefault()}
      aria-label={t('panel.title')}
    >
      <AdvancedSwitch label={t('panel.advanced')} checked={advanced} onChange={setAdvanced} />
      <Section id="instrument" title={t('panel.instrument')}>
        <div className="field framed full">
          <div className="field-head">
            <label htmlFor="preset">{t('presets.label')}</label>
            <HelpButton topic="instrumentType" label={t('presets.label')} />
          </div>
          <select
            id="preset"
            value={presetId ?? ''}
            onChange={(e) => isPresetId(e.target.value) && applyPreset(e.target.value)}
          >
            {presetId === null && <option value="">{t('presets.custom')}</option>}
            {presetIds.map((id) => (
              <option key={id} value={id}>
                {presetLabel(id, i18n.language)}
              </option>
            ))}
          </select>
        </div>
        {presetId !== null && isModified(params) && (
          <div className="modified full">
            <span>
              <span className="modified-dot" aria-hidden="true" />
              {t('panel.modified')}
            </span>
            <button
              type="button"
              className="link-button"
              aria-label={t('panel.reset')}
              onClick={() => applyPreset(presetId)}
            >
              {t('panel.resetShort')}
            </button>
          </div>
        )}
      </Section>

      <Section
        id="scale"
        title={t('panel.scale')}
        forceOpen={hasError(
          'scaleLength',
          'scaleBass',
          'scaleTreble',
          'perpendicularFret',
          'fretCount',
          'extraLength',
        )}
      >
        {/* Fanned frets (iteration 22, mockup P1): the switch stays at the top of the section. */}
        <CheckboxField
          label={t('params.multiscale')}
          checked={params.multiscale}
          onChange={setMultiscale}
          help="multiscale"
        />
        {params.multiscale ? (
          <>
            {num('scaleBass')}
            {num('scaleTreble')}
            {num('perpendicularFret', 'count')}
          </>
        ) : (
          num('scaleLength')
        )}
        {num('fretCount', 'count')}
        {showAdvanced('extraLength') && num('extraLength', 'length', true)}
      </Section>

      <Section
        id="widths"
        title={widthsAdvanced ? t('panel.widths') : t('panel.widthsSimple')}
        forceOpen={hasError(
          'widthAtNut',
          'widthAt12',
          'stringSpreadAtNut',
          'stringSpreadAtSaddle',
          'edgeToBassString',
          'edgeToTrebleString',
          'stringCount',
          'stringGauges',
        )}
      >
        {/* Either the widths or the string spacing defines the width (iteration 15). Without the
            advanced parameters, only the two values of the selected mode are shown. */}
        {!widthsAdvanced ? (
          params.widthMode === 'width' ? (
            <>
              {num('widthAtNut')}
              {num('widthAt12')}
            </>
          ) : (
            <>
              {num('stringSpreadAtNut')}
              {num('stringSpreadAtSaddle')}
            </>
          )
        ) : (
          <>
            <div className="field framed full">
              <div className="field-head">
                <label htmlFor="width-mode">{t('params.widthMode')}</label>
                <HelpButton topic="widthMode" label={t('params.widthMode')} />
              </div>
              <select
                id="width-mode"
                value={params.widthMode}
                onChange={(e) => setWidthMode(e.target.value as WidthMode)}
              >
                {WIDTH_MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(`widthMode.${m}`)}
                  </option>
                ))}
              </select>
            </div>
            {params.widthMode === 'width' ? (
              <>
                {num('widthAtNut')}
                {num('widthAt12')}
              </>
            ) : (
              <>
                {num('stringSpreadAtNut')}
                {num('stringSpreadAtSaddle')}
                <NumberField
                  testId="param-stringCount"
                  label={t('params.stringCount')}
                  value={params.stringCount}
                  kind="count"
                  unit={unit}
                  help="stringCount"
                  errors={errors.stringCount}
                  onChange={setStringCount}
                />
                <div className="field framed">
                  <div className="field-head">
                    <label htmlFor="string-spacing">{t('params.stringSpacing')}</label>
                    <HelpButton topic="stringSpacing" label={t('params.stringSpacing')} />
                  </div>
                  <select
                    id="string-spacing"
                    value={params.stringSpacing}
                    onChange={(e) => setParam('stringSpacing', e.target.value as StringSpacing)}
                  >
                    {STRING_SPACINGS.map((s) => (
                      <option key={s} value={s}>
                        {t(`strings.spacing.${s}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field framed full">
                  <div className="field-head">
                    <label htmlFor="string-set">{t('strings.set')}</label>
                    <HelpButton topic="stringSet" label={t('strings.set')} />
                  </div>
                  <select
                    id="string-set"
                    value={stringSet?.id ?? ''}
                    onChange={(e) => e.target.value && applyStringSet(e.target.value)}
                  >
                    {!stringSet && <option value="">{t('strings.custom')}</option>}
                    {STRING_SET_CATEGORIES.map((category) => {
                      const sets = setsForCount.filter((x) => x.category === category);
                      return (
                        sets.length > 0 && (
                          <optgroup key={category} label={t(`strings.category.${category}`)}>
                            {sets.map((x) => (
                              <option key={x.id} value={x.id}>
                                {stringSetLabel(x, i18n.language)}
                              </option>
                            ))}
                          </optgroup>
                        )
                      );
                    })}
                  </select>
                </div>
                <div className="group-head full">
                  <span id="gauges-label">{t('params.stringGauges')}</span>
                  <HelpButton topic="stringGauges" label={t('params.stringGauges')} />
                </div>
                {params.stringGauges.map((gauge, i) => (
                  <NumberField
                    key={i}
                    testId={`gauge-${i + 1}`}
                    label={t('strings.gauge', { n: i + 1 })}
                    value={gauge}
                    kind="length"
                    unit={unit}
                    onChange={(v) => setGauge(i, v)}
                  />
                ))}
                {errors.stringGauges && (
                  <div className="field-error full" role="alert">
                    {errors.stringGauges.join(' ')}
                  </div>
                )}
              </>
            )}
            {num('edgeToBassString')}
            {num('edgeToTrebleString')}
          </>
        )}
      </Section>

      <Section
        id="radius"
        title={t('panel.radius')}
        forceOpen={hasError('radiusAtNut', 'radiusAt12', 'thickness')}
      >
        <CheckboxField label={t('panel.flat')} checked={flat} onChange={setFlat} help="flat" />
        {num('radiusAtNut')}
        {num('radiusAt12')}
        {num('thickness', 'length', true)}
      </Section>

      {showAdvanced(...slotKeys) && (
        <Section
          id="slots"
          title={t('panel.slots')}
          defaultOpen={false}
          summary={slotSummary}
          forceOpen={hasError(
            'fretSlotWidth',
            'fretSlotDepth',
            'fretLineWidth',
            'fretLineDepth',
            'bindingWidth',
          )}
        >
          <CheckboxField
            label={t('params.fretless')}
            help="fretless"
            checked={params.fretless}
            onChange={(v) => setParam('fretless', v)}
          />
          {params.fretless ? (
            <>
              <CheckboxField
                label={t('params.fretLines')}
                help="fretLines"
                checked={params.fretLines}
                onChange={(v) => setParam('fretLines', v)}
              />
              {params.fretLines && num('fretLineWidth')}
              {params.fretLines && num('fretLineDepth')}
            </>
          ) : (
            <>
              {num('fretSlotWidth')}
              {num('fretSlotDepth')}
            </>
          )}
          <CheckboxField
            label={t('params.blindBinding')}
            help="blindBinding"
            checked={params.blindBinding}
            onChange={(v) => setParam('blindBinding', v)}
          />
          {params.blindBinding && num('bindingWidth', 'length', true)}
        </Section>
      )}

      {/* Side dots (iteration 24): in the standard view, after the fret slots. */}
      <SideDotSection params={params} unit={unit} />

      {showAdvanced(...nutKeys) && (
        <Section
          id="head"
          title={t('panel.nut')}
          defaultOpen={false}
          summary={nutSummary}
          forceOpen={hasError(
            'zeroFretNutDistance',
            'zeroFretSlotDepth',
            'nutSlotWidth',
            'nutSlotDepth',
            'nutSlotExtension',
          )}
        >
          {/* Zero fret and nut slot (iteration 16). A fretless board has no zero fret. */}
          {!params.fretless && (
            <CheckboxField
              label={t('params.zeroFret')}
              help="zeroFret"
              checked={params.zeroFret}
              onChange={(v) => setParam('zeroFret', v)}
            />
          )}
          {zeroFret && (
            <>
              {num('zeroFretNutDistance', 'length', true)}
              {/* Shows the fret slot depth until a depth of its own is entered. */}
              <NumberField
                testId="param-zeroFretSlotDepth"
                label={t('params.zeroFretSlotDepth')}
                value={params.zeroFretSlotDepth ?? params.fretSlotDepth}
                kind="length"
                unit={unit}
                wide
                help="zeroFretSlotDepth"
                errors={errors.zeroFretSlotDepth}
                onChange={(v) => setParam('zeroFretSlotDepth', v)}
              />
            </>
          )}
          <CheckboxField
            label={t('params.nutSlot')}
            help="nutSlot"
            checked={params.nutSlot}
            onChange={(v) => setParam('nutSlot', v)}
          />
          {params.nutSlot && (
            <>
              {num('nutSlotWidth')}
              {num('nutSlotDepth')}
              {num('nutSlotExtension', 'length', true)}
            </>
          )}
        </Section>
      )}

      {(advanced || jobHasErrors) && (
        <Section
          id="material"
          title={t('panel.material')}
          defaultOpen={false}
          summary={`${t(`materials.${job.material}`)} · ${formatInputValue(job.blankThickness, unit)} ${unit}`}
          forceOpen={jobHasErrors}
        >
          <div className="field framed full">
            <div className="field-head">
              <label htmlFor="fixture">{t('job.fixture')}</label>
              <HelpButton topic="fixture" label={t('job.fixture')} />
            </div>
            <select id="fixture" value={job.fixture} onChange={(e) => setFixture(e.target.value)}>
              {FIXTURES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field framed full">
            <div className="field-head">
              <label htmlFor="material">{t('job.material')}</label>
              <HelpButton topic="material" label={t('job.material')} />
            </div>
            <select
              id="material"
              value={job.material}
              onChange={(e) => setMaterial(e.target.value)}
            >
              {MATERIALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(`materials.${m.id}`)}
                </option>
              ))}
            </select>
          </div>
          {JOB_LENGTH_KEYS.map(jobNum)}
        </Section>
      )}
      <PinSection unit={unit} board={board} advanced={advanced} />
    </form>
  );
}

/**
 * The "Advanced parameters" switch at the top of the panel (iteration 18): a plain row without a
 * frame, so it reads as a view setting rather than a parameter.
 */
function AdvancedSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="advanced-switch">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="checkbox"
        className="switch"
        data-testid="advanced-switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  );
}
