import { useTranslation } from 'react-i18next';
import { GeometryDebug } from './ui/GeometryDebug';
import { LanguageSelect } from './ui/LanguageSelect';

export function App() {
  const { t } = useTranslation();
  return (
    <div className="app">
      <header className="app-header">
        <h1>{t('app.title')}</h1>
        <LanguageSelect />
      </header>
      <main>
        <p>{t('app.tagline')}</p>
        <p className="status">{t('app.status')}</p>
        <GeometryDebug />
      </main>
    </div>
  );
}
