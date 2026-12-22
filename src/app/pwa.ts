/**
 * The app as an installed app (see scripts/pwa/): the service worker is registered in the built site,
 * the browser's offer to install the app is kept for the menu and the settings, whether there is a
 * network, and what an installed app is opened with (a shortcut, a link) while it is open already.
 */
import { create } from 'zustand';
import { saveLoadedData } from '../data/load.ts';

/** The event Chrome and Edge send when the app can be installed (not in the DOM's types yet). */
interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

interface Pwa {
  /** Shows the browser's install question; there while the browser offers to install the app. */
  install: (() => Promise<void>) | null;
  /** No network: the app shows what it saved. */
  offline: boolean;
}

export const usePwa = create<Pwa>(() => ({ install: null, offline: typeof navigator !== 'undefined' && navigator.onLine === false }));

/** Whether the app runs as an installed app (from the home screen or the start menu). */
export const installed = () =>
  (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** An iPhone or iPad, where an app is installed from the share menu (Safari offers no install question). */
export const appleDevice = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function setupPwa(options: { base?: string; worker?: boolean } = {}) {
  const { base = import.meta.env.BASE_URL, worker = import.meta.env.PROD } = options;
  addEventListener('online', () => usePwa.setState({ offline: false }));
  addEventListener('offline', () => usePwa.setState({ offline: true }));
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    const offer = event as InstallPrompt;
    usePwa.setState({
      install: async () => {
        await offer.prompt();
        usePwa.setState({ install: null });
      },
    });
  });
  addEventListener('appinstalled', () => usePwa.setState({ install: null }));
  openLaunches();
  // The worker exists only in the built site; the dev server would serve the page instead.
  if (!worker || !('serviceWorker' in navigator)) return;
  // A first visit: the worker takes the page over after the game data was read, and saves only what
  // is read through it. So the data is asked for again then, and one visit is enough to start
  // without a network (the Windows app says so of its first start).
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', saveLoadedData, { once: true });
  void navigator.serviceWorker.register(`${base}sw.js`).catch(() => undefined);
}

/** What Chrome and Edge hand an installed app that is opened again (not in the DOM's types yet). */
interface LaunchQueue {
  setConsumer: (consumer: (params: { targetURL?: string }) => void) => void;
}

/**
 * An installed app that is open already is brought forward when it is opened again (the manifest's
 * launch_handler), with the address it was opened with: a shortcut's page (#/map) or a sync or
 * friend link. The app goes there; the bare address (the app's icon) leaves the page as it is. The
 * address the page was loaded with is the page already.
 */
export function openLaunches() {
  const queue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;
  if (!queue) return;
  let loaded: string | null = location.href;
  queue.setConsumer(({ targetURL }) => {
    const first = loaded;
    loaded = null;
    if (!targetURL || targetURL === first) return;
    const { hash } = new URL(targetURL);
    if (hash && hash !== '#' && hash !== '#/' && hash !== location.hash) location.hash = hash;
  });
}

/** The browser's bar takes the theme's background colour. */
export function themeColor(): void {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (color && meta) meta.setAttribute('content', color);
}
