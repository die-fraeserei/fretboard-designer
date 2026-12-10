import { useTranslation } from 'react-i18next';
import type { LengthUnit } from '../core/units';
import { useDesignStore } from '../state/designStore';

const UNITS: LengthUnit[] = ['mm', 'in'];

export function UnitToggle() {
  const { t } = useTranslation();
  const unit = useDesignStore((s) => s.unit);
  const setUnit = useDesignStore((s) => s.setUnit);
  return (
    <fieldset className="unit-toggle">
      <legend>{t('units.label')}</legend>
      {UNITS.map((u) => (
        <label key={u}>
          <input
            type="radio"
            name="unit"
            value={u}
            checked={unit === u}
            onChange={() => setUnit(u)}
          />
          {t(`units.${u}`)}
        </label>
      ))}
    </fieldset>
  );
}
