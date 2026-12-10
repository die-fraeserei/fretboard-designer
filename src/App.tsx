import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { computeFretboard } from './core/fretboard';
import { useDesignStore } from './state/designStore';
import { DerivedInfo } from './ui/DerivedInfo';
import { issueMessage } from './ui/issues';
import { LanguageSelect } from './ui/LanguageSelect';
import { ParameterPanel } from './ui/ParameterPanel';
import { ShareButton } from './ui/ShareButton';
import { TopView2D } from './ui/TopView2D';
import { UnitToggle } from './ui/UnitToggle';

export function App() {
  const { t } = useTranslation();
  const params = useDesignStore((s) => s.params);
  const unit = useDesignStore((s) => s.unit);
  const result = useMemo(() => computeFretboard(params), [params]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>{t('app.title')}</h1>
        <div className="header-controls">
          <UnitToggle />
          <LanguageSelect />
          <ShareButton />
        </div>
      </header>
      <div className="layout">
        <aside>
          <ParameterPanel issues={result.ok ? [] : result.issues} />
        </aside>
        <main>
          {result.ok ? (
            <>
              <TopView2D geometry={result.geometry} unit={unit} />
              <DerivedInfo geometry={result.geometry} unit={unit} />
            </>
          ) : (
            <div className="invalid" role="alert" data-testid="invalid-design">
              <p>{t('geometry.invalid')}</p>
              <ul>
                {result.issues.map((i) => (
                  <li key={`${i.field}-${i.code}`}>
                    {t(`params.${i.field}`)}: {issueMessage(i, unit, t)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
