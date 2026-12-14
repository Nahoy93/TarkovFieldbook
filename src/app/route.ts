import { useSyncExternalStore } from 'react';
import { onPanelStep } from './back.ts';

/** The pages: those in the menu, in its order, then the Kappa and Lightkeeper planner (opened from the overview and the quest list). */
export const PAGES = ['overview', 'quests', 'map', 'hideout', 'items', 'story', 'goals'] as const;
export type Page = (typeof PAGES)[number];

/**
 * A link to share progress with: one of the player's own devices (#/sync/id.token.key, the record
 * with the key to read it and the token to write it) or a friend's share (#/friend/id.key, read only).
 */
export type SyncLink = { kind: 'device'; id: string; token: string; key: string } | { kind: 'friend'; id: string; key: string };

export interface Route {
  page: Page;
  /** What follows the page: a quest, map, station or item id ("#/map/customs" gives "customs"). */
  arg?: string;
  /** The old settings page (#/settings): the overview with the settings panel open. */
  settings?: boolean;
  /** A sync or friend link: the overview, with the link to confirm (null: the link is not whole). */
  link?: SyncLink | null;
}

const LINK_ID = /^[\w-]{22}$/;
const LINK_TOKEN = /^[\w-]{22,64}$/;
const LINK_KEY = /^[\w-]{43}$/;

/** A link's text after #/sync/ or #/friend/, if it is whole. */
export function parseLink(kind: 'sync' | 'friend', text: string): SyncLink | null {
  const parts = text.trim().split('.');
  if (kind === 'sync' && parts.length === 3 && LINK_ID.test(parts[0]) && LINK_TOKEN.test(parts[1]) && LINK_KEY.test(parts[2]))
    return { kind: 'device', id: parts[0], token: parts[1], key: parts[2] };
  if (kind === 'friend' && parts.length === 2 && LINK_ID.test(parts[0]) && LINK_KEY.test(parts[1])) return { kind: 'friend', id: parts[0], key: parts[1] };
  return null;
}

/** A link pasted or typed: the whole address, or only what follows the #. */
export function readLink(text: string): SyncLink | null {
  const match = /#\/?(sync|friend)\/([\w.-]+)/.exec(text.trim());
  return match ? parseLink(match[1] as 'sync' | 'friend', match[2]) : null;
}

/** The address a link opens, on this site. */
export function linkUrl(link: SyncLink): string {
  const hash = link.kind === 'device' ? `#/sync/${link.id}.${link.token}.${link.key}` : `#/friend/${link.id}.${link.key}`;
  return new URL(hash, window.location.href).href;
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
  if (name === 'sync' || name === 'friend') return { page: 'overview', link: parseLink(name, sub ?? '') };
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
