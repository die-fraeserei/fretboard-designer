import { useTranslation } from 'react-i18next';
import { supportedLanguages, type Language } from '../i18n';
import { Flag } from './flags/Flags';
import { MenuButton } from './MenuButton';

/** Language dropdown in the header: shows the current flag; German first (the default). */
export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  const ordered = [...supportedLanguages].sort((a, b) => (a === 'de' ? -1 : b === 'de' ? 1 : 0));
  const value = (supportedLanguages as string[]).includes(i18n.language)
    ? (i18n.language as Language)
    : 'de';
  return (
    <MenuButton
      label={t('language.label')}
      value={value}
      iconOnly
      options={ordered.map((lng) => ({
        value: lng,
        label: t(`language.${lng}`),
        icon: <Flag language={lng} />,
      }))}
      onChange={(lng) => void i18n.changeLanguage(lng)}
    />
  );
}
