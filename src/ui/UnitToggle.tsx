import { useTranslation } from 'react-i18next';
import type { LengthUnit } from '../core/units';
import { useDesignStore } from '../state/designStore';
import { MenuButton } from './MenuButton';

const UNITS: LengthUnit[] = ['mm', 'in'];

/** Display unit dropdown in the header (the export panel has its own unit choice). */
export function UnitToggle() {
  const { t } = useTranslation();
  const unit = useDesignStore((s) => s.unit);
  const setUnit = useDesignStore((s) => s.setUnit);
  return (
    <MenuButton
      label={t('units.label')}
      value={unit}
      options={UNITS.map((u) => ({ value: u, label: t(`units.${u}`) }))}
      onChange={setUnit}
    />
  );
}
