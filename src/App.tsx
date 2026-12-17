import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ErrorBoundary } from './app/ErrorBoundary.tsx';
import { Ico, type IconName } from './app/icons.tsx';
import { useLive } from './app/liveFlag.ts';
import { permission, savedFolder, setFollowing, wasFollowing, type LogsFolder } from './app/logsFolder.ts';
import { closeTour, useNews } from './app/news.ts';
import { installed, themeColor, usePwa } from './app/pwa.ts';
import { useBundle, useModel, type Model } from './app/model.ts';
import { raidMap, useRaid } from './app/raid.ts';
import { go, href, replace, useRoute, type Page } from './app/route.ts';
import { resumeShots } from './app/shots.ts';
import { useTimerAlerts } from './app/timers.ts';
import { Lightbox, toast, Toasts, typing, useUI } from './app/ui.tsx';
import { clearDraft, isChoosing, keyDown, keyUp, listenAddon, sendDraft } from './app/morseKey.ts';
import { loadNewer, useUpdates } from './app/updates.ts';
import { staleDays } from './data/freshness.ts';
import { inShell } from './desktop/bridge.ts';
import { nameRaidMap } from './desktop/game.ts';
import { heldInGame, listenKeys } from './desktop/keys.ts';
import { useDesktopPrefs } from './desktop/prefs.ts';
import { answerOffer } from './desktop/setup.ts';
import { useDesktop } from './desktop/state.ts';
import { installUpdate } from './desktop/update.ts';
import { useFormat } from './format.ts';
import i18n from './i18n/index.ts';
import Tour from './overlays/Tour.tsx';
import Hideout from './pages/Hideout.tsx';
import Items from './pages/Items.tsx';
import MapPage from './pages/MapPage.tsx';
import Overview from './pages/Overview.tsx';
import Quests from './pages/Quests.tsx';
import { useStore } from './state/store.ts';
import { syncServer } from './sync/api.ts';
import { unread, useChat, useChatPrefs, useMorse } from './sync/chatState.ts';

// Loaded when first needed: the story, and the panels that open on request. The intro starts
// loading at once for a first visit, alongside the game data.
const loadOnboarding = () => import('./overlays/Onboarding.tsx');
if (!useStore.getState().settings.onboarded) void loadOnboarding().catch(() => undefined);
const Onboarding = lazy(loadOnboarding);
// The search loads when the browser is idle, so it is there at the first Ctrl K.
const loadPalette = () => import('./overlays/Palette.tsx');
const Palette = lazy(loadPalette);
const SettingsSheet = lazy(() => import('./overlays/SettingsSheet.tsx'));
const LinkDialog = lazy(() => import('./overlays/LinkDialog.tsx'));
const ChatSheet = lazy(() => import('./overlays/ChatSheet.tsx'));
const Story = lazy(() => import('./pages/Story.tsx'));
const Goals = lazy(() => import('./pages/Goals.tsx'));

/**
 * Follows the game again in the remembered folder; `ask` lets the browser ask for its permission (a
 * click). The Windows app has no folder to give and nothing to ask: its shell knows the game's.
 */
async function resumeFollowing(folder: LogsFolder | null, ask: boolean) {
  if (folder && (await permission(folder, ask)) !== 'granted') {
    if (ask) {
      setFollowing(false);
      useLive.setState({ resume: null });
    } else useLive.setState({ resume: folder });
    return;
  }
  try {
    const { startLive } = await import('./app/live.ts');
    await startLive(folder ?? undefined);
  } catch {
    setFollowing(false);
    useLive.setState({ resume: null });
    toast({ title: i18n.t('top.resumeFailed'), icon: 'alert' });
  }
}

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
    themeColor();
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

/** The menu item a page belongs to: the Kappa and Lightkeeper planner is part of the quests. */
const current = (page: Page): Page => (page === 'goals' ? 'quests' : page);

function Shell() {
  const { t } = useTranslation();
  const m = useM();
  const route = useRoute();
  const ui = useUI();
  const onboarded = useStore((s) => s.settings.onboarded);
  const install = usePwa((s) => s.install);
  const gAt = useRef(0);
  // The hideout's countdowns: the app says when one is done.
  useTimerAlerts(m.stationName);

  // The page's name in the window's title: an installed app's window, the taskbar and the tab show it.
  useEffect(() => {
    document.title = route.page === 'overview' ? 'TarkovFieldbook' : `${t(`nav.${route.page}`)} · TarkovFieldbook`;
  }, [route.page, t]);

  // A new page starts at its top: the main area (or, on a phone, the page) keeps its scroll otherwise.
  useEffect(() => {
    const main = document.getElementById('main');
    if (main) main.scrollTop = 0;
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }, [route.page]);

  // Following the game when the page closed: go on (one click if the browser asks again).
  useEffect(() => {
    if (!wasFollowing()) return;
    if (inShell()) void resumeFollowing(null, false);
    else void savedFolder().then((folder) => folder && resumeFollowing(folder, false));
  }, []);

  // Following the screenshots when the page closed: the same (the click is on the map).
  useEffect(() => {
    void resumeShots().catch(() => undefined);
  }, []);

  // The old settings page opens the settings panel.
  useEffect(() => {
    if (!route.settings) return;
    useUI.getState().set({ sheet: 'settings' });
    replace('overview');
  }, [route.settings]);

  // Sharing and sync, where the site has a sync server: the engine loads and keeps the progress in step,
  // and the chat listens to the player's and the friends' rooms.
  useEffect(() => {
    if (!syncServer()) return;
    void import('./sync/engine.ts').then((engine) => engine.startSync(), () => undefined);
    void import('./sync/chat.ts').then((chat) => chat.startChat(), () => undefined);
  }, []);

  // A sync or friend link is asked about in a dialog; the address loses it at once, as it holds a key.
  useEffect(() => {
    if (route.link === undefined) return;
    if (!route.link) toast({ title: t('link.broken'), icon: 'alert' });
    else if (!syncServer()) toast({ title: t('link.noServer'), icon: 'alert' });
    else useUI.getState().set({ link: route.link, sheet: false, palette: false });
    replace('overview');
  }, [route.link, t]);

  useEffect(() => {
    const load = () => void loadPalette().catch(() => undefined);
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(load, { timeout: 5000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(load, 2500);
    return () => clearTimeout(id);
  }, []);

  // The chat's Morse key and send key, where the player chose them (morseKey.ts), before the shortcuts:
  // a key that writes is left to a text field being typed in, and with Ctrl, Alt or Cmd to the shortcuts.
  useEffect(() => {
    const said = (result: 'sent' | 'empty' | 'unsent') => {
      if (result === 'unsent' && document.visibilityState === 'visible') toast({ title: t('chat.keyNoRoom'), icon: 'info' });
    };
    const which = (e: KeyboardEvent) => {
      if (isChoosing()) return null;
      const { morseKey, sendKey } = useChatPrefs.getState();
      const bound = e.code === morseKey?.code ? 'morse' : e.code === sendKey?.code ? 'send' : null;
      if (!bound || (typing(e) && e.key.length === 1)) return null;
      if (!/^(Control|Shift|Alt|Meta)/.test(e.code) && (e.ctrlKey || e.altKey || e.metaKey)) return null;
      return bound;
    };
    const down = (e: KeyboardEvent) => {
      const bound = which(e);
      if (!bound) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (bound === 'morse') keyDown(performance.now());
      else void sendDraft().then(said);
    };
    // Up whatever else is down, or the tone would sound on (a key that is not down does nothing).
    const up = (e: KeyboardEvent) => {
      if (e.code === useChatPrefs.getState().morseKey?.code) keyUp(performance.now());
    };
    // A key held down as the app loses focus would never come up here (one held in the game, in the
    // Windows app, comes up when its shell says so).
    const blur = () => {
      if (!heldInGame()) keyUp(performance.now());
    };
    addEventListener('keydown', down, true);
    addEventListener('keyup', up, true);
    addEventListener('blur', blur);
    const stopAddon = listenAddon(said);
    // The Windows app's shell hears the keys in the game, as the browser add-on does.
    const stopShell = inShell() ? listenKeys(said) : null;
    return () => {
      removeEventListener('keydown', down, true);
      removeEventListener('keyup', up, true);
      removeEventListener('blur', blur);
      stopAddon();
      stopShell?.();
    };
  }, [t]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useUI.getState().set({ palette: !useUI.getState().palette, seed: '' });
        return;
      }
      // The search is open but still loading: keep what is typed for it.
      const open = useUI.getState();
      if (open.palette && !document.querySelector('.pal-in input')) {
        if (e.key === 'Escape') open.set({ palette: false, seed: '' });
        else if (e.key === 'Backspace') open.set({ seed: open.seed.slice(0, -1) });
        else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) open.set({ seed: open.seed + e.key });
        else return;
        e.preventDefault();
        return;
      }
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = useUI.getState();
      if (s.palette || s.sheet || s.chat || s.lightbox || s.link) return;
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
    // The same figure as the quest list's "To do" tab.
    quests: m.counts.todo,
    hideout: m.stations.filter((s) => s.status === 'ready').length,
  };
  const fill = route.page === 'quests' || route.page === 'map';

  let page: ReactNode;
  if (route.page === 'quests') page = <Quests id={route.arg} />;
  else if (route.page === 'map') page = <MapPage mapId={route.arg} />;
  else if (route.page === 'hideout') page = <Hideout id={route.arg} />;
  else if (route.page === 'items') page = <Items id={route.arg} />;
  else if (route.page === 'story') page = <Story />;
  else if (route.page === 'goals') page = <Goals id={route.arg} />;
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
            <a key={n.page} className="nv" href={href(n.page)} aria-current={current(route.page) === n.page ? 'page' : undefined}>
              <Ico n={n.icon} />
              {t(`nav.${n.page}`)}
              {!!badge[n.page] && <span className="bdg">{badge[n.page]}</span>}
            </a>
          ))}
        </div>
        <div className="sp" />
        {/* While the browser offers it (Chrome and Edge): the app gets its own window and works without a network. */}
        {install && !installed() && !inShell() && (
          <button type="button" className="nv" onClick={() => void install()} title={t('nav.installTitle')}>
            <Ico n="download" />
            {t('nav.install')}
          </button>
        )}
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
        {/* One stack, so that two notes at once lie under each other on the map and not on each other. */}
        <div className="banners">
          {m.b.data.meta.source === 'fixtures' && <p className="banner">{t('app.sampleData')}</p>}
          <FollowOffer />
          <RaidMapAsk />
          <AppUpdate />
          <Update />
          <Offline />
          <StaleData />
        </div>
        <ErrorBoundary resetKey={`${route.page}/${route.arg ?? ''}`}>
          <Suspense fallback={<p className="pload">{t('app.loading')}</p>}>{page}</Suspense>
        </ErrorBoundary>
        {!fill && <Credit />}
      </main>

      <nav className="bnav" aria-label={t('nav.label')}>
        {NAV.map((n) => (
          <a key={n.page} className="nv" href={href(n.page)} aria-current={current(route.page) === n.page ? 'page' : undefined}>
            <Ico n={n.icon} />
            {t(`nav.${n.page}`)}
            {!!badge[n.page] && <span className="bdg">{badge[n.page]}</span>}
          </a>
        ))}
      </nav>

      <ErrorBoundary compact resetKey={`${ui.palette}/${ui.sheet}/${ui.chat}/${!!ui.link}`} onClose={() => ui.set({ palette: false, sheet: false, chat: false, link: null })}>
        <Suspense fallback={null}>
          {ui.palette && <Palette />}
          {ui.sheet && <SettingsSheet />}
          {ui.chat && !ui.sheet && <ChatSheet />}
          {!onboarded && <Onboarding />}
          {ui.link && <LinkDialog link={ui.link} />}
        </Suspense>
      </ErrorBoundary>
      {ui.keys && <KeysHelp />}
      {onboarded && <Tour />}
      <Lightbox />
      <Toasts>
        <MorseBar />
        <KeyerBar />
      </Toasts>
    </div>
  );
}

/**
 * The chat, wherever the site has a sync server, with the friends' new messages counted on it. With
 * no one to chat with yet, the chat says what it takes.
 */
function ChatButton() {
  const { t } = useTranslation();
  const open = useUI((s) => s.chat);
  const messages = useChat((c) => c.messages);
  const seen = useChatPrefs((p) => p.seen);
  if (!syncServer()) return null;
  const count = unread(messages, seen);
  return (
    <button
      type="button"
      className="newsbtn chatbtn"
      onClick={() => useUI.getState().set({ chat: !open, sheet: false })}
      aria-expanded={open}
      aria-label={count ? t('chat.buttonNew', { count }) : t('chat.title')}
      title={t('chat.title')}
    >
      <Ico n="chat" />
      {count > 0 && (
        <span className="bdg" aria-hidden="true">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </button>
  );
}

/** The Morse code playing: who wrote what, and a button that stops it (in the chat, while it is open). */
function MorseBar() {
  const { t } = useTranslation();
  const playing = useMorse((m) => m.playing);
  const stop = useMorse((m) => m.stop);
  const chat = useUI((s) => s.chat);
  if (!playing || chat) return null;
  return (
    <div className="toast morse">
      <span className="ti">
        <Ico n="sound" className="sm" />
      </span>
      <div className="grow">
        <b>{t('chat.morseFrom', { name: playing.from })}</b>
        <small>{playing.text}</small>
        <code aria-hidden="true">{playing.code}</code>
      </div>
      <button type="button" className="btn sm ghost" onClick={stop}>
        <Ico n="stop" className="sm" />
        {t('chat.stopMorse')}
      </button>
    </div>
  );
}

/** What the player keys in Morse code with the chat closed: the draft and the letter being keyed, to send or clear. */
function KeyerBar() {
  const { t } = useTranslation();
  const draft = useChat((c) => c.draft);
  const keying = useChat((c) => c.keying);
  const chat = useUI((s) => s.chat);
  if (chat || !(draft || keying)) return null;
  const send = () =>
    void sendDraft().then((result) => {
      if (result === 'unsent') toast({ title: t('chat.keyNoRoom'), icon: 'info' });
    });
  return (
    <div className="toast morse keyer" role="status">
      <span className="ti">
        <Ico n="chat" className="sm" />
      </span>
      <div className="grow">
        <b>{t('chat.keyed')}</b>
        <small>
          {draft}
          {keying && <code>{keying}</code>}
        </small>
      </div>
      <button type="button" className="btn sm" onClick={send}>
        <Ico n="send" className="sm" />
        {t('chat.send')}
      </button>
      <button type="button" className="btn sm ghost ic" onClick={clearDraft} aria-label={t('chat.clearDraft')} title={t('chat.clearDraft')}>
        <Ico n="close" className="sm" />
      </button>
    </div>
  );
}

/** The Windows app's first start, when its shell found the game: offers to follow it from now on. */
function FollowOffer() {
  const { t } = useTranslation();
  const offer = useDesktop((d) => d.offer);
  const onboarded = useStore((s) => s.settings.onboarded);
  const [busy, setBusy] = useState(false);
  if (!offer || !onboarded) return null;
  const yes = async () => {
    setBusy(true);
    const done = await answerOffer(true);
    if (done.logs) toast({ title: t('desktop.following'), sub: t(done.shots ? 'desktop.followingBoth' : 'desktop.followingLogs'), icon: 'live' });
    else toast({ title: t('top.resumeFailed'), icon: 'alert' });
  };
  return (
    <div className="banner upd offer" role="status">
      <span>{t('desktop.offer')}</span>
      <button type="button" className="btn sm" onClick={() => void yes()} disabled={busy}>
        <Ico n="live" className="sm" />
        {t('desktop.offerYes')}
      </button>
      <button type="button" className="btn ghost sm" onClick={() => void answerOffer(false)} disabled={busy}>
        {t('desktop.offerNo')}
      </button>
    </div>
  );
}

/**
 * The game loads a map under a name the app does not know (the Windows app, which shows the raid's
 * map by itself): the player says once which map it is, and the app remembers.
 */
function RaidMapAsk() {
  const { t } = useTranslation();
  const m = useM();
  const raid = useRaid();
  const follow = useDesktopPrefs((p) => p.followRaid);
  const taught = useDesktopPrefs((p) => p.maps);
  const { ask } = raidMap(raid, (id) => m.map.has(id), taught);
  if (!ask || !follow) return null;
  return (
    <div className="banner upd raidask" role="status">
      <span>{t('raid.ask', { name: ask })}</span>
      <select className="sel" value="" onChange={(e) => e.target.value && nameRaidMap(ask, e.target.value === '-' ? '' : e.target.value)} aria-label={t('raid.askChoose')}>
        <option value="">{t('raid.askChoose')}</option>
        {m.maps.map((x) => (
          <option key={x.map.id} value={x.map.id}>
            {x.map.name}
          </option>
        ))}
        <option value="-">{t('raid.askNone')}</option>
      </select>
    </div>
  );
}

/** How long something has gone on, counted in the window: minutes and seconds, and hours should it come to that. */
function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return <span className="clock">{s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`}</span>;
}

/**
 * What the game is doing, by its log (the Windows app, while it follows the game): a map loads, the
 * queue, a match, the countdown, the raid with its clock. It opens the raid's map.
 */
function RaidChip() {
  const { t } = useTranslation();
  const m = useM();
  const raid = useRaid();
  const taught = useDesktopPrefs((p) => p.maps);
  if (raid.phase === 'idle') return null;
  const { mapId } = raidMap(raid, (id) => m.map.has(id), taught);
  const map = (mapId && m.map.get(mapId)?.name) || raid.location;
  const inside = (
    <>
      <span className="dot" aria-hidden="true" />
      {t(`raid.${raid.phase}`)}
      {map && <span className="where">{map}</span>}
      {/* The queue and the raid are worth timing; the clock is not read out every second. */}
      {(raid.phase === 'matching' || raid.phase === 'raid') && (
        <span aria-hidden="true">
          <Clock since={raid.since} />
        </span>
      )}
    </>
  );
  return mapId ? (
    <a className={`livechip raid ${raid.phase}`} href={href('map', mapId)} title={t('raid.title')}>
      {inside}
    </a>
  ) : (
    <span className={`livechip raid ${raid.phase}`} title={t('raid.title')}>
      {inside}
    </span>
  );
}

/**
 * The Windows app: a newer version of the program is out. Said when the app did not install it by
 * itself (the game seemed to be running, the app had been open a while, or the player turned that
 * off), and never in the middle of a raid or a queue.
 */
function AppUpdate() {
  const { t } = useTranslation();
  const newer = useDesktop((d) => d.newer);
  const updating = useDesktop((d) => d.updating);
  const later = useDesktop((d) => d.later);
  const phase = useRaid((r) => r.phase);
  if (!newer) return null;
  if (updating === 'installing')
    return (
      <p className="banner appupd" role="status">
        {t('desktop.update.installing', { version: newer })}
      </p>
    );
  if (updating !== 'no' || later === newer || phase !== 'idle') return null;
  return (
    <div className="banner upd appupd" role="status">
      <span>{t('desktop.update.ready', { version: newer })}</span>
      <button type="button" className="btn sm" onClick={() => void installUpdate()}>
        <Ico n="download" className="sm" />
        {t('desktop.update.install')}
      </button>
      <button type="button" className="btn ghost ic sm" onClick={() => useDesktop.setState({ later: newer })} aria-label={t('app.updateLater')} title={t('app.updateLater')}>
        <Ico n="close" className="sm" />
      </button>
    </div>
  );
}

/** Offers a newer build of the site, found while the app is in use: new data from the night, or a new version. */
function Update() {
  const { t } = useTranslation();
  const next = useUpdates((s) => s.next);
  const dismissed = useUpdates((s) => s.dismissed);
  if (!next || next === dismissed) return null;
  return (
    <div className="banner upd" role="status">
      <span>{t('app.update')}</span>
      <button type="button" className="btn sm" onClick={loadNewer}>
        <Ico n="refresh" className="sm" />
        {t('app.updateNow')}
      </button>
      <button type="button" className="btn ghost ic sm" onClick={() => useUpdates.setState({ dismissed: next })} aria-label={t('app.updateLater')} title={t('app.updateLater')}>
        <Ico n="close" className="sm" />
      </button>
    </div>
  );
}

/** Says so when there is no network: the app shows the data it saved, of that day. */
function Offline() {
  const { t } = useTranslation();
  const m = useM();
  const format = useFormat();
  const offline = usePwa((s) => s.offline);
  if (!offline) return null;
  return (
    <p className="banner" role="status">
      {t('app.offline', { date: format.date(m.b.data.meta.fetchedAt) })}
    </p>
  );
}

/** Says so when the wiki data has not been refreshed for a few days (the nightly run has stopped). */
function StaleData() {
  const { t } = useTranslation();
  const m = useM();
  const format = useFormat();
  const [now] = useState(() => Date.now());
  const days = staleDays(m.b.data.meta, now);
  if (days === null) return null;
  return (
    <p className="banner" role="status">
      {t('app.staleData', { count: days, date: format.date(m.b.data.meta.fetchedAt) })}
    </p>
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
  const resume = useLive((s) => s.resume);
  const inRaid = useRaid((r) => r.phase !== 'idle');
  const side = p.faction ? p.faction.toUpperCase() : 'PMC';
  const unseen = useNews((s) => s.unseen);
  const tour = useUI((s) => s.tour);
  const onboarded = useStore((s) => s.settings.onboarded);
  const [today] = useState(() => new Date());
  const crumb: Record<Page, string> = {
    overview: today.toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
    quests: t('top.quests', { todo: m.counts.todo, done: m.counts.done, total: m.tasks.length }),
    map: t('top.map'),
    hideout: t('top.hideout', { built: m.hideoutLevels.built, total: m.hideoutLevels.total }),
    items: t('top.items'),
    story: t('top.story'),
    goals: t('top.goals'),
  };
  return (
    <header className="top">
      <h1>{t(`nav.${page}`)}</h1>
      <span className="crumb">{crumb[page]}</span>
      <span className="grow" />
      {live && !inRaid && (
        <button type="button" className="livechip" onClick={() => set({ sheet: 'import' })} title={t('top.liveTitle')}>
          <span className="dot" aria-hidden="true" />
          {t('top.live')}
        </button>
      )}
      {live && inRaid && <RaidChip />}
      {!live && resume && (
        <button type="button" className="livechip off" onClick={() => void resumeFollowing(resume, true)} title={t('top.resumeTitle')}>
          <Ico n="live" className="sm" />
          {t('top.resume')}
        </button>
      )}
      {onboarded && (unseen || tour) && (
        <button
          type="button"
          className="newsbtn"
          onClick={() => (tour ? closeTour() : set({ tour: true }))}
          aria-expanded={tour}
          aria-label={t('tour.title')}
          title={t('tour.title')}
        >
          <Ico n="sparkle" />
          {unseen && <span className="dot" aria-hidden="true" />}
        </button>
      )}
      <ChatButton />
      {/* Named by its visible text (hidden but read out on a phone). */}
      <button type="button" className="search" onClick={() => set({ palette: true })} aria-keyshortcuts="Control+K">
        <Ico n="search" />
        <span>{t('top.search')}</span>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      {/* Named by what it shows, after a hidden "Your profile:". */}
      <button type="button" className="pchip" onClick={() => set({ sheet: 'profile' })}>
        <span className="sr">{t('top.profile')}: </span>
        <span className="av">
          <Ico n="user" className="sm" />
        </span>
        <span className="side">{side}</span> <b>{p.level}</b> <span className="mode">{t(`modes.${mode}`)}</span>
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
        <div className="hd">
          <h2>{t('keys.title')}</h2>
          <button type="button" className="btn ghost ic" onClick={() => set({ keys: false })} aria-label={t('common.close')}>
            <Ico n="close" />
          </button>
        </div>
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

