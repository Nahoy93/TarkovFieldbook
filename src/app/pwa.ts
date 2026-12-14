/**
 * The app as an installed app (see scripts/pwa/): the service worker is registered in the built site,
 * the browser's offer to install the app is kept for the settings, and whether there is a network.
 */
import { create } from 'zustand';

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
  // The worker exists only in the built site; the dev server would serve the page instead.
  if (worker && 'serviceWorker' in navigator) void navigator.serviceWorker.register(`${base}sw.js`).catch(() => undefined);
}

/** The browser's bar takes the theme's background colour. */
export function themeColor(): void {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (color && meta) meta.setAttribute('content', color);
}
