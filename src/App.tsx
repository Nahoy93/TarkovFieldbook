import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Ico, type IconName } from './app/icons.tsx';
import { useLive } from './app/liveFlag.ts';
import { useBundle, useModel, type Model } from './app/model.ts';
import { go, href, replace, useRoute, type Page } from './app/route.ts';
import { Lightbox, Toasts, typing, useUI } from './app/ui.tsx';
import i18n from './i18n/index.ts';
import Tour from './overlays/Tour.tsx';
import Hideout from './pages/Hideout.tsx';
import Items from './pages/Items.tsx';
import MapPage from './pages/MapPage.tsx';
import Overview from './pages/Overview.tsx';
import Quests from './pages/Quests.tsx';
import { useStore } from './state/store.ts';

// Loaded when first needed: the story, and the panels that open on request. The intro starts
// loading at once for a first visit, alongside the game data.
const loadOnboarding = () => import('./overlays/Onboarding.tsx');
if (!useStore.getState().settings.onboarded) void loadOnboarding().catch(() => undefined);
const Onboarding = lazy(loadOnboarding);
const Palette = lazy(() => import('./overlays/Palette.tsx'));
const SettingsSheet = lazy(() => import('./overlays/SettingsSheet.tsx'));
const Story = lazy(() => import('./pages/Story.tsx'));

const Ctx = createContext<Model | null>(null);
/** The model of the shown game mode: every page and overlay reads it. */
export const useM = () => useContext(Ctx)!;

export default function App() {
  const { t } = useTranslation();
  const mode = useStore((s) => s.settings.mode);
  const theme = useStore((s) => s.settings.theme);
  const lang = useStore((s) => s.settings.lang);
  const { bundle, error, retry } = useBundle(mode);
  // The progress of the mode whose data is shown (the last one, while another loads).
  const profile = useStore((s) => s.profiles[bundle?.mode ?? s.settings.mode]);
  const model = useModel(bundle, profile);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    if (i18n.language !== lang) void i18n.changeLanguage(lang);
  }, [lang]);

  if (error && !model)
    return (
      <div className="boot-wrap">
        <div role="alert">
          <p className="mark">TarkovFieldbook</p>
          <p>{t('app.loadError', { error })}</p>
          <button type="button" className="btn" onClick={retry}>
            {t('app.retry')}
          </button>
        </div>
      </div>
    );
  if (!model)
    return (
      <div className="boot-wrap">
        <div>
          <p className="mark">TarkovFieldbook</p>
          <p>{t('app.loading')}</p>
        </div>
      </div>
    );
  return (
    <Ctx.Provider value={model}>
      <Shell />
    </Ctx.Provider>
  );
}

const NAV: { page: Page; icon: IconName; key: string }[] = [
  { page: 'overview', icon: 'home', key: 'o' },
  { page: 'quests', icon: 'quests', key: 'q' },
  { page: 'map', icon: 'map', key: 'm' },
  { page: 'hideout', icon: 'hideout', key: 'h' },
  { page: 'items', icon: 'items', key: 'i' },
  { page: 'story', icon: 'story', key: 's' },
];

function Shell() {
  const { t } = useTranslation();
  const m = useM();
  const route = useRoute();
  const ui = useUI();
  const onboarded = useStore((s) => s.settings.onboarded);
  const gAt = useRef(0);

  // A new page starts at its top: the main area (or, on a phone, the page) keeps its scroll otherwise.
  useEffect(() => {
    const main = document.getElementById('main');
    if (main) main.scrollTop = 0;
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }, [route.page]);

  // The old settings page opens the settings panel.
  useEffect(() => {
    if (!route.settings) return;
    useUI.getState().set({ sheet: 'settings' });
    replace('overview');
  }, [route.settings]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useUI.getState().set({ palette: !useUI.getState().palette });
        return;
      }
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = useUI.getState();
      if (s.palette || s.sheet || s.lightbox) return;
      if (e.key === '/') {
        e.preventDefault();
        s.set({ palette: true });
      } else if (e.key === '?') s.set({ keys: !s.keys });
      else if (e.key === 'g') gAt.current = Date.now();
      else if (Date.now() - gAt.current < 1200) {
        const nav = NAV.find((n) => n.key === e.key);
        if (nav) go(nav.page);
        gAt.current = 0;
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const badge: Partial<Record<Page, number>> = {
    quests: m.counts.available,
    hideout: m.stations.filter((s) => s.status === 'ready').length,
  };
  const fill = route.page === 'quests' || route.page === 'map';

  let page: ReactNode;
  if (route.page === 'quests') page = <Quests id={route.arg} />;
  else if (route.page === 'map') page = <MapPage mapId={route.arg} />;
  else if (route.page === 'hideout') page = <Hideout id={route.arg} />;
  else if (route.page === 'items') page = <Items id={route.arg} />;
  else if (route.page === 'story') page = <Story />;
  else page = <Overview />;

  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => (e.preventDefault(), document.getElementById('main')?.focus())}>
        {t('nav.skip')}
      </a>
      <nav className="rail" aria-label={t('nav.label')}>
        <a className="logo" href={href('overview')} aria-label={t('nav.home')}>
          <Logo />
        </a>
        <div className="nav">
          {NAV.map((n) => (
            <a key={n.page} className="nv" href={href(n.page)} aria-current={route.page === n.page ? 'page' : undefined}>
              <Ico n={n.icon} />
              {t(`nav.${n.page}`)}
              {!!badge[n.page] && <span className="bdg">{badge[n.page]}</span>}
            </a>
          ))}
        </div>
        <div className="sp" />
        <button type="button" className="nv" onClick={() => ui.set({ keys: true })} title={t('nav.keysTitle')}>
          <Ico n="keyboard" />
          {t('nav.keys')}
        </button>
        <button type="button" className="nv" onClick={() => ui.set({ sheet: 'settings' })} title={t('nav.settingsTitle')}>
          <Ico n="gear" />
          {t('nav.settings')}
        </button>
      </nav>

      <TopBar page={route.page} />

      <main className={`main${fill ? ' fill' : ''}`} id="main" tabIndex={-1}>
        {m.b.data.meta.source === 'fixtures' && <p className="banner">{t('app.sampleData')}</p>}
        <Suspense fallback={<p className="pload">{t('app.loading')}</p>}>{page}</Suspense>
        {!fill && <Credit />}
      </main>

      <nav className="bnav" aria-label={t('nav.label')}>
        {NAV.map((n) => (
          <a key={n.page} className="nv" href={href(n.page)} aria-current={route.page === n.page ? 'page' : undefined}>
            <Ico n={n.icon} />
            {t(`nav.${n.page}`)}
            {!!badge[n.page] && <span className="bdg">{badge[n.page]}</span>}
          </a>
        ))}
      </nav>

      <Suspense fallback={null}>
        {ui.palette && <Palette />}
        {ui.sheet && <SettingsSheet />}
        {!onboarded && <Onboarding />}
      </Suspense>
      {ui.keys && <KeysHelp />}
      {onboarded && <Tour />}
      <Lightbox />
      <Toasts />
    </div>
  );
}

/** Where the data comes from, as its licence asks. */
export function Credit() {
  const { t } = useTranslation();
  return (
    <footer className="credit">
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
  );
}

function TopBar({ page }: { page: Page }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const mode = useStore((s) => s.settings.mode);
  const lang = useStore((s) => s.settings.lang);
  const set = useUI((s) => s.set);
  const live = useLive((s) => s.on);
  const [today] = useState(() => new Date());
  const crumb: Record<Page, string> = {
    overview: today.toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
    quests: t('top.quests', { todo: m.counts.todo, done: m.counts.done, total: m.tasks.length }),
    map: t('top.map'),
    hideout: t('top.hideout', { built: m.hideoutLevels.built, total: m.hideoutLevels.total }),
    items: t('top.items'),
    story: t('top.story'),
  };
  return (
    <header className="top">
      <h1>{t(`nav.${page}`)}</h1>
      <span className="crumb">{crumb[page]}</span>
      <span className="grow" />
      {live && (
        <button type="button" className="livechip" onClick={() => set({ sheet: 'import' })} title={t('top.liveTitle')}>
          <span className="dot" aria-hidden="true" />
          {t('top.live')}
        </button>
      )}
      <button type="button" className="search" onClick={() => set({ palette: true })} aria-label={t('top.searchLabel')}>
        <Ico n="search" />
        <span>{t('top.search')}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <button type="button" className="pchip" onClick={() => set({ sheet: 'profile' })} aria-label={t('top.profile')}>
        <span className="av">
          <Ico n="user" className="sm" />
        </span>
        <span className="side">{p.faction ? p.faction.toUpperCase() : 'PMC'}</span>
        <b>{p.level}</b>
        <span className="mode">{t(`modes.${mode}`)}</span>
      </button>
    </header>
  );
}

function KeysHelp() {
  const { t } = useTranslation();
  const set = useUI((s) => s.set);
  const rows: [string[], string][] = [
    [['Ctrl', 'K'], t('keys.search')],
    [['G', 'O'], t('keys.go', { page: t('nav.overview') })],
    [['G', 'Q'], t('keys.go', { page: t('nav.quests') })],
    [['G', 'M'], t('keys.go', { page: t('nav.map') })],
    [['G', 'H'], t('keys.go', { page: t('nav.hideout') })],
    [['G', 'I'], t('keys.go', { page: t('nav.items') })],
    [['G', 'S'], t('keys.go', { page: t('nav.story') })],
    [['J', 'K'], t('keys.nextQuest')],
    [['X'], t('keys.markDone')],
    [['F'], t('keys.find')],
    [['Esc'], t('keys.close')],
    [['?'], t('keys.help')],
  ];
  return (
    <>
      <div className="scrim" onClick={() => set({ keys: false })} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={t('keys.title')}>
        <header>
          <h2>{t('keys.title')}</h2>
          <button type="button" className="btn ghost ic" onClick={() => set({ keys: false })} aria-label={t('common.close')}>
            <Ico n="close" />
          </button>
        </header>
        <div className="keysgrid">
          {rows.map(([keys, text]) => (
            <div key={text} style={{ display: 'contents' }}>
              <span>
                {keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </span>
              <span className="mut">{text}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 3 27 8.5v8.2c0 6.2-4.6 10.6-11 12.3C9.6 27.3 5 22.9 5 16.7V8.5z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M11 11h10M11 15.5h7M11 20h4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

