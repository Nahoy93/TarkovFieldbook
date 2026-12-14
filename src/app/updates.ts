/**
 * Keeps an open app up to date. The site is built anew for every change and every night with the
 * wiki's new data, and its version.json names the build (scripts/pwa/plugin.ts). An app that stays
 * open for days (installed on a computer, or on a phone, where it only sleeps) would otherwise go on
 * with the data and the code it started with. So it looks for a newer build every half hour while it
 * shows, when it shows again after a while, and when a newer build took over from another window.
 * Back after a while, the app loads the newer build at once (the player sees it start); while it is in
 * use, a banner offers it, so the map is not reloaded under the player in a raid.
 */
import { create } from 'zustand';

/** How often an app that shows looks for a newer build. */
export const CHECK_EVERY = 30 * 60_000;
/** Hidden at least this long, the app looks when it shows again, and loads a newer build at once. */
export const AWAY = 10 * 60_000;

interface Updates {
  /** A newer build on the site (its id), or null. */
  next: string | null;
  /** The newer build whose banner the player closed: the banner comes back for a build after it. */
  dismissed: string | null;
}

export const useUpdates = create<Updates>(() => ({ next: null, dismissed: null }));

/** What a look for a newer build found: one, none, or nothing (no network, or a site without version.json). */
export type Found = 'newer' | 'current' | 'failed';

/** The id of the build the site has now, or '' when it cannot be read. */
export async function siteBuild(base = import.meta.env.BASE_URL): Promise<string> {
  try {
    // Past the browser's and the service worker's saved copies (sw.js leaves the file to the network).
    const response = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return '';
    const value: unknown = await response.json();
    const build = value && typeof value === 'object' ? (value as { build?: unknown }).build : undefined;
    return typeof build === 'string' && /^[\da-z]{1,16}$/.test(build) ? build : '';
  } catch {
    return '';
  }
}

/**
 * Whether the site's build is newer than this app's. Ids are the build's time in base 36, so an older
 * build still served for a moment after a deploy (a cache on the way) is not offered.
 */
export function isNewer(site: string, mine: string): boolean {
  const a = parseInt(site, 36);
  const b = parseInt(mine, 36);
  return Number.isFinite(a) && Number.isFinite(b) ? a > b : site !== mine;
}

/** Looks for a build newer than this app's: one that is found is offered in the banner. */
export async function checkForUpdate(mine = __BUILD_ID__, base?: string): Promise<Found> {
  const site = await siteBuild(base);
  if (!site) return 'failed';
  if (!isNewer(site, mine)) return 'current';
  if (useUpdates.getState().next !== site) useUpdates.setState({ next: site });
  return 'newer';
}

let reloading = false;

/** Whether the app is loading again: what breaks meanwhile (a part of the old build that is gone) is not shown. */
export const isReloading = () => reloading;

/** Loads the newer build: the page itself comes from the network first (sw.js), and the rest with it. */
export function loadNewer() {
  reloading = true;
  location.reload();
}

/**
 * Starts looking for newer builds, in the built site only (`on`): the dev server has no version.json.
 * Returns how to stop (for the tests).
 */
export function watchUpdates({ on = import.meta.env.PROD, reload = loadNewer, now = Date.now }: { on?: boolean; reload?: () => void; now?: () => number } = {}): () => void {
  if (!on) return () => undefined;
  const hidden = () => document.visibilityState === 'hidden';
  let hiddenAt: number | null = hidden() ? now() : null;
  const timer = setInterval(() => {
    if (!hidden()) void checkForUpdate();
  }, CHECK_EVERY);
  const shown = () => {
    if (hidden()) {
      hiddenAt ??= now();
      return;
    }
    const away = hiddenAt === null ? 0 : now() - hiddenAt;
    hiddenAt = null;
    if (away >= AWAY) void checkForUpdate().then((found) => found === 'newer' && reload());
  };
  document.addEventListener('visibilitychange', shown);
  // A newer build that another window loaded takes this page over too (sw.js), and the parts of the
  // app this page has not loaded yet are gone with the old build (main.tsx reloads if one is asked for).
  const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const takenOver = () => void checkForUpdate();
  worker?.addEventListener('controllerchange', takenOver);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', shown);
    worker?.removeEventListener('controllerchange', takenOver);
  };
}
