import { useSyncExternalStore } from 'react';

export const ROUTES = ['quests', 'story', 'map', 'hideout', 'items', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

const segments = (hash: string) =>
  hash
    .replace(/^#\/?/, '')
    .split('?')[0]
    .split('/')
    .filter(Boolean);

export function parseRoute(hash: string): Route {
  const name = segments(hash)[0] ?? '';
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'quests';
}

/** What follows the route ("#/map/customs" gives "customs"). */
export function parseSubPath(hash: string): string | undefined {
  const sub = segments(hash)[1];
  return sub ? decodeURIComponent(sub) : undefined;
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

/** Hash routing (#/quests, #/hideout …) works on GitHub Pages without server rewrites. */
export function useHashRoute(): Route {
  return useSyncExternalStore(
    subscribe,
    () => parseRoute(window.location.hash),
    () => 'quests' as Route,
  );
}

export function useHashSubPath(): string | undefined {
  return useSyncExternalStore(
    subscribe,
    () => parseSubPath(window.location.hash),
    () => undefined,
  );
}

export const routeHref = (route: Route, sub?: string) => `#/${route}${sub ? `/${encodeURIComponent(sub)}` : ''}`;
