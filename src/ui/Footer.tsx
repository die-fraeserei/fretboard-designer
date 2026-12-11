import { useTranslation } from 'react-i18next';

export const SITE_URL = 'https://die-fraeserei.de';
export const REPOSITORY_URL = 'https://github.com/die-fraeserei/fretboard-designer';

/** Light footer line (docs/design.md §12.1, iteration 12, variant B). */
export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="app-footer">
      <span>
        {t('footer.madeBy')} <a href={SITE_URL}>die-fraeserei.de</a>
      </span>
      <span>
        <a href={REPOSITORY_URL}>GitHub</a> · v{__APP_VERSION__}
      </span>
    </footer>
  );
}
