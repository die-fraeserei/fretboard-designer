import { useTranslation } from 'react-i18next';
import { MEASURE_KEYS, useDisplayStore, type DisplayKey } from '../state/displayStore';
import { CheckboxField } from './CheckboxField';
import { Section } from './Section';

const ELEMENT_KEYS: DisplayKey[] = ['strings', 'centerline', 'fretNumbers'];

/**
 * The panel to the right of the top view (iterations 15 and 18): a card in the style of the
 * parameter sections with switches for the reference elements and the three groups of measures.
 * The DXF export contains the same elements.
 */
export function DisplayPanel() {
  const { t } = useTranslation();
  const display = useDisplayStore((s) => s.display);
  const setDisplay = useDisplayStore((s) => s.setDisplay);
  const toggle = (key: DisplayKey) => (
    <CheckboxField
      key={key}
      label={t(`display.${key}`)}
      checked={display[key]}
      onChange={(on) => setDisplay(key, on)}
    />
  );
  return (
    <div className="display-panel">
      <Section id="display" title={t('display.title')}>
        {ELEMENT_KEYS.map(toggle)}
        <div className="group-head full">{t('display.measures')}</div>
        {MEASURE_KEYS.map(toggle)}
      </Section>
      <p className="display-panel-hint">{t('display.exportHint')}</p>
    </div>
  );
}
