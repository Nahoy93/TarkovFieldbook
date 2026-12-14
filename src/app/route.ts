import { useSyncExternalStore } from 'react';
import { onPanelStep } from './back.ts';

/** The pages: those in the menu, in its order, then the Kappa and Lightkeeper planner (opened from the overview and the quest list). */
export const PAGES = ['overview', 'quests', 'map', 'hideout', 'items', 'story', 'goals'] as const;
export type Page = (typeof PAGES)[number];

export interface Route {
  page: Page;
  /** What follows the page: a quest, map, station or item id ("#/map/customs" gives "customs"). */
  arg?: string;
  /** The old settings page (#/settings): the overview with the settings panel open. */
  settings?: boolean;
}

const segments = (hash: string) =>
  hash
    .replace(/^#\/?/, '')
    .split('?')[0]
    .split('/')
    .filter(Boolean);

export function parseRoute(hash: string): Route {
  const [name = '', sub] = segments(hash);
  if (name === 'settings') return { page: 'overview', settings: true };
  if (!(PAGES as readonly string[]).includes(name)) return { page: 'overview' };
  let arg: string | undefined;
  try {
    arg = sub ? decodeURIComponent(sub) : undefined;
  } catch {
    arg = undefined;
  }
  return { page: name as Page, arg };
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

let last: { hash: string; route: Route } = { hash: '', route: { page: 'overview' } };

/** Hash routing (#/quests, #/map/customs …) works on GitHub Pages without server rewrites. */
export function useRoute(): Route {
  return useSyncExternalStore(
    subscribe,
    () => {
      const hash = window.location.hash;
      if (hash !== last.hash) last = { hash, route: parseRoute(hash) };
      return last.route;
    },
    () => last.route,
  );
}

export const href = (page: Page, arg?: string) =>
  page === 'overview' && !arg ? '#/' : `#/${page}${arg ? `/${encodeURIComponent(arg)}` : ''}`;

/**
 * Goes to a page (and keeps the browser's back button working). From an open panel the page takes
 * the panel's step in the history, so Back goes to the page before, not to the panel again.
 */
export function go(page: Page, arg?: string) {
  const next = href(page, arg);
  if (window.location.hash === next) return;
  if (onPanelStep()) window.location.replace(next);
  else window.location.hash = next;
}

/** Changes the address without a new step in the history (a default map chosen, for example). */
export function replace(page: Page, arg?: string) {
  history.replaceState(history.state, '', href(page, arg));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
