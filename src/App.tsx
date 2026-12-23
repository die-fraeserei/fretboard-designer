import { lazy, Suspense, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { computeFretboard } from './core/fretboard';
import { camConfigFor } from './core/jobParams';
import { boardPins } from './core/pins';
import { useDesignStore } from './state/designStore';
import { CamPanel } from './ui/CamPanel';
import { CrossSections } from './ui/CrossSections';
import { Dimensions } from './ui/Dimensions';
import { DisplayPanel } from './ui/DisplayPanel';
import { useDisplayStore } from './state/displayStore';
import { ExportMenu } from './ui/ExportMenu';
import { FixtureView2D } from './ui/FixtureView2D';
import { SideDotsView } from './ui/SideDotsView';
import { Footer } from './ui/Footer';
import { issueMessage } from './ui/issues';
import { LanguageSelect } from './ui/LanguageSelect';
import { ParameterPanel } from './ui/ParameterPanel';
import { ShareButton } from './ui/ShareButton';
import { TopView2D } from './ui/TopView2D';
import { UnitToggle } from './ui/UnitToggle';

// three.js is large: load the 3D view only when it is first shown.
const View3D = lazy(() => import('./ui/View3D').then((m) => ({ default: m.View3D })));

type ViewTab = 'top' | '3d' | 'dims' | 'fixture' | 'sideDots' | 'cam';
/** The Fixture tab (iteration 23) is only shown in the Grid pin mode. */
const TABS: ViewTab[] = ['top', '3d', 'dims', 'fixture', 'sideDots', 'cam'];

export function App() {
  const { t } = useTranslation();
  const params = useDesignStore((s) => s.params);
  const unit = useDesignStore((s) => s.unit);
  const result = useMemo(() => computeFretboard(params), [params]);
  const [chosenTab, setTab] = useState<ViewTab>('top');
  const display = useDisplayStore((s) => s.display);
  const job = useDesignStore((s) => s.job);
  const pins = useMemo(
    () => (result.ok ? boardPins(result.geometry, camConfigFor(job)) : undefined),
    [result, job],
  );
  const toggleGridPin = useDesignStore((s) => s.toggleGridPin);
  const setPins = useDesignStore((s) => s.setPins);
  const gridMode = pins?.mode === 'grid';
  // Leaving the Grid mode hides the Fixture tab; its place is taken by the top view.
  // The Side dots tab only while they are on (iteration 24).
  const sideDots = params.sideDots;
  const shown = (id: ViewTab) => (id !== 'fixture' || gridMode) && (id !== 'sideDots' || sideDots);
  const tab: ViewTab = shown(chosenTab) ? chosenTab : 'top';
  const tabs = TABS.filter(shown);

  return (
    <div className="app">
      <header className="app-header">
        <h1>{t('app.title')}</h1>
        <div className="header-controls">
          <ExportMenu result={result} unit={unit} />
          <UnitToggle />
          <LanguageSelect />
          <ShareButton />
        </div>
      </header>
      <div className="layout">
        <aside>
          <ParameterPanel
            issues={result.ok ? [] : result.issues}
            maxCrownThickness={result.ok ? result.geometry.maxCrownThickness : null}
            board={result.ok ? { params: result.params, geometry: result.geometry } : null}
          />
        </aside>
        <main>
          {result.ok ? (
            <>
              <div role="tablist" className="view-tabs" aria-label={t('view.tabsLabel')}>
                {tabs.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`tab-${id}`}
                    aria-selected={tab === id}
                    aria-controls="view-panel"
                    onClick={() => setTab(id)}
                  >
                    {t(`view.tab.${id}`)}
                  </button>
                ))}
              </div>
              <div role="tabpanel" id="view-panel" aria-labelledby={`tab-${tab}`}>
                {tab === 'top' ? (
                  <div className="top-view-tab">
                    <TopView2D
                      params={result.params}
                      geometry={result.geometry}
                      unit={unit}
                      display={display}
                      pins={pins}
                    />
                    <DisplayPanel />
                  </div>
                ) : tab === 'cam' ? (
                  <CamPanel params={result.params} geometry={result.geometry} unit={unit} />
                ) : tab === 'fixture' ? (
                  <FixtureView2D
                    params={result.params}
                    geometry={result.geometry}
                    fixture={camConfigFor(job).fixture}
                    picked={job.pinGrid}
                    unit={unit}
                    onToggle={toggleGridPin}
                    onClear={() => setPins({ pinGrid: [] })}
                  />
                ) : tab === 'sideDots' ? (
                  <SideDotsView params={result.params} geometry={result.geometry} unit={unit} />
                ) : tab === 'dims' ? (
                  <Dimensions params={result.params} geometry={result.geometry} unit={unit} />
                ) : (
                  <Suspense fallback={<p className="view-message">{t('view.loading3d')}</p>}>
                    <View3D params={result.params} geometry={result.geometry} />
                  </Suspense>
                )}
              </div>
              {/* The CAM, Fixture and Side dots tabs have their own view of the board: no profiles
                  below them (iterations 18, 23 and 24). */}
              {tab !== 'cam' && tab !== 'fixture' && tab !== 'sideDots' && (
                <CrossSections params={result.params} geometry={result.geometry} unit={unit} />
              )}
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
      <Footer />
    </div>
  );
}
