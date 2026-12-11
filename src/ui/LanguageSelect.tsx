import { useTranslation } from 'react-i18next';
import { supportedLanguages } from '../i18n';
import { Flag } from './flags/Flags';

/** Language switch: one flag button per language (German first, the default). */
export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  const ordered = [...supportedLanguages].sort((a, b) => (a === 'de' ? -1 : b === 'de' ? 1 : 0));
  return (
    <div className="language-select" role="group" aria-label={t('language.label')}>
      {ordered.map((lng) => {
        const label = t(`language.${lng}`);
        return (
          <button
            key={lng}
            type="button"
            lang={lng}
            aria-pressed={i18n.language === lng}
            aria-label={label}
            title={label}
            onClick={() => void i18n.changeLanguage(lng)}
          >
            <Flag language={lng} />
          </button>
        );
      })}
    </div>
  );
}
