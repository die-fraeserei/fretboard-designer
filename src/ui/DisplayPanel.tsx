import { useTranslation } from 'react-i18next';
import { DISPLAY_KEYS, useDisplayStore } from '../state/displayStore';
import { CheckboxField } from './CheckboxField';

/**
 * The panel to the right of the top view (iteration 15): switches for the reference elements, in
 * the style of the parameter switches. The DXF export contains the same elements.
 */
export function DisplayPanel() {
  const { t } = useTranslation();
  const display = useDisplayStore((s) => s.display);
  const setDisplay = useDisplayStore((s) => s.setDisplay);
  return (
    <section className="display-panel" aria-labelledby="display-panel-title">
      <h2 id="display-panel-title" className="display-panel-title">
        {t('display.title')}
      </h2>
      {DISPLAY_KEYS.map((key) => (
        <CheckboxField
          key={key}
          label={t(`display.${key}`)}
          checked={display[key]}
          onChange={(on) => setDisplay(key, on)}
        />
      ))}
      <p className="display-panel-hint">{t('display.exportHint')}</p>
    </section>
  );
}
