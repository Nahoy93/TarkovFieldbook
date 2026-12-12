import { useEffect, useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { routeHref, useHashRoute, type Route } from './app/useHashRoute.ts';
import { Seg, Stepper } from './components/controls.tsx';
import type { Faction } from './data/types.ts';
import { makeLookups, useGameData } from './data/useGameData.ts';
import i18n from './i18n/index.ts';
import { MAX_LEVEL, MODES } from './state/profile.ts';
import { useProfile, useSettings, useStore } from './state/store.ts';
import { HideoutView } from './views/HideoutView.tsx';
import { ItemsView } from './views/ItemsView.tsx';
import { MapView } from './views/MapView.tsx';
import { QuestsView } from './views/QuestsView.tsx';
import { SettingsView } from './views/SettingsView.tsx';
import { StoryView } from './views/StoryView.tsx';

const NAV: Route[] = ['quests', 'story', 'map', 'hideout', 'items', 'settings'];

function Header({ route }: { route: Route }) {
  const { t } = useTranslation();
  const settings = useSettings();
  const profile = useProfile();
  const { setMode, setFaction, setLevel } = useStore.getState();

  return (
    <header className="abar">
      <div className="brand">
        <span className="mark">TarkovFieldbook</span>
        <small>{t('app.tagline')}</small>
      </div>
      <nav className="tabs" aria-label={t('nav.label')}>
        {NAV.map((r) => (
          <a key={r} href={routeHref(r)} aria-current={route === r ? 'page' : undefined}>
            {t(`nav.${r}`)}
          </a>
        ))}
      </nav>
      <div className="prof">
        <Seg
          small
          label={t('profile.mode')}
          value={settings.mode}
          onChange={setMode}
          options={MODES.map((mode) => ({ value: mode, label: t(`modes.${mode}`) }))}
        />
        <Seg<Faction>
          small
          label={t('profile.faction')}
          value={profile.faction}
          onChange={setFaction}
          options={[
            { value: 'usec', label: 'USEC' },
            { value: 'bear', label: 'BEAR' },
          ]}
        />
        <span className="fld">
          {t('profile.level')}
          <Stepper
            value={profile.level}
            min={1}
            max={MAX_LEVEL}
            label={t('profile.level')}
            lessLabel={t('profile.levelDown')}
            moreLabel={t('profile.levelUp')}
            onChange={setLevel}
          />
        </span>
      </div>
    </header>
  );
}

export default function App() {
  const { t } = useTranslation();
  const settings = useSettings();
  const route = useHashRoute();
  const data = useGameData(settings.mode);
  const gameData = data.status === 'ready' ? data.data : null;
  const lookups = useMemo(() => (gameData ? makeLookups(gameData) : null), [gameData]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => {
    document.documentElement.lang = settings.lang;
    if (i18n.language !== settings.lang) void i18n.changeLanguage(settings.lang);
  }, [settings.lang]);

  let view;
  if (route === 'settings') {
    view = <SettingsView data={data.status === 'ready' ? data.data : null} />;
  } else if (data.status === 'loading') {
    view = <p className="empty">{t('app.loading')}</p>;
  } else if (data.status === 'error' || !lookups) {
    view = (
      <div className="empty" role="alert">
        <p>{t('app.loadError', { error: data.status === 'error' ? data.error : '' })}</p>
        <button type="button" className="btn" onClick={data.retry}>
          {t('app.retry')}
        </button>
      </div>
    );
  } else if (route === 'map') {
    view = <MapView data={data.data} lookups={lookups} />;
  } else if (route === 'story') {
    view = <StoryView data={data.data} lookups={lookups} />;
  } else if (route === 'hideout') {
    view = <HideoutView data={data.data} lookups={lookups} />;
  } else if (route === 'items') {
    view = <ItemsView data={data.data} lookups={lookups} />;
  } else {
    view = <QuestsView data={data.data} lookups={lookups} />;
  }

  return (
    <div className="app">
      <Header route={route} />
      {data.status === 'ready' && data.data.meta.source === 'fixtures' && <p className="banner">{t('app.sampleData')}</p>}
      <main className="view">{view}</main>
      <footer className="afoot">
        <span>
          <Trans
            i18nKey="app.dataCredit"
            components={{
              wiki: <a href="https://escapefromtarkov.fandom.com/" target="_blank" rel="noreferrer" />,
              license: <a href="https://www.fandom.com/licensing" target="_blank" rel="noreferrer" />,
            }}
          />
        </span>
        <span>{t('app.notAffiliated')}</span>
      </footer>
    </div>
  );
}
