import { useTranslation } from 'react-i18next';
import type { FretboardParams, ParamKey, ValidationIssue } from '../core/params';
import { isPresetId, presetIds } from '../core/presets';
import { currentPresetId, isModified, useDesignStore } from '../state/designStore';
import { CheckboxField } from './CheckboxField';
import { messagesByField } from './issues';
import { NumberField } from './NumberField';

type NumericKey = {
  [K in ParamKey]: NonNullable<FretboardParams[K]> extends number ? K : never;
}[ParamKey];

export function ParameterPanel({ issues }: { issues: ValidationIssue[] }) {
  const { t } = useTranslation();
  const { params, unit, setParam, setFlat, applyPreset } = useDesignStore();
  const errors = messagesByField(issues, unit, t);
  const presetId = currentPresetId(params);
  const flat = params.radiusAtNut === null && params.radiusAt12 === null;

  const num = (key: NumericKey, kind: 'length' | 'count' = 'length') => {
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
        errors={errors[key]}
        onChange={(v) => setParam(key, v)}
      />
    );
  };

  return (
    <form
      className="parameter-panel"
      onSubmit={(e) => e.preventDefault()}
      aria-label={t('panel.title')}
    >
      <fieldset>
        <legend>{t('panel.instrument')}</legend>
        <div className="field">
          <label htmlFor="preset">{t('presets.label')}</label>
          <select
            id="preset"
            value={presetId ?? ''}
            onChange={(e) => isPresetId(e.target.value) && applyPreset(e.target.value)}
          >
            {presetId === null && <option value="">{t('presets.custom')}</option>}
            {presetIds.map((id) => (
              <option key={id} value={id}>
                {t(`presets.${id}`)}
              </option>
            ))}
          </select>
        </div>
        {presetId !== null && isModified(params) && (
          <div className="modified">
            <span>{t('panel.modified')}</span>{' '}
            <button type="button" onClick={() => applyPreset(presetId)}>
              {t('panel.reset')}
            </button>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>{t('panel.scale')}</legend>
        {num('scaleLength')}
        {num('fretCount', 'count')}
        {num('extraLength')}
      </fieldset>

      <fieldset>
        <legend>{t('panel.widths')}</legend>
        {num('widthAtNut')}
        {num('widthAt12')}
        {num('edgeToBassString')}
        {num('edgeToTrebleString')}
      </fieldset>

      <fieldset>
        <legend>{t('panel.radius')}</legend>
        <CheckboxField label={t('panel.flat')} checked={flat} onChange={setFlat} />
        {num('radiusAtNut')}
        {num('radiusAt12')}
        {num('thickness')}
      </fieldset>

      <fieldset>
        <legend>{t('panel.slots')}</legend>
        <CheckboxField
          label={t('params.fretless')}
          checked={params.fretless}
          onChange={(v) => setParam('fretless', v)}
        />
        {params.fretless ? (
          <>
            <CheckboxField
              label={t('params.fretLines')}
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
          checked={params.blindBinding}
          onChange={(v) => setParam('blindBinding', v)}
        />
        {params.blindBinding && num('bindingWidth')}
      </fieldset>
    </form>
  );
}
