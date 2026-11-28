import { useSyncExternalStore } from 'react';

export const ROUTES = ['quests', 'map', 'hideout', 'items', 'settings'] as const;
export type Route = (typeof ROUTES)[number];

export function parseRoute(hash: string): Route {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return (ROUTES as readonly string[]).includes(name) ? (name as Route) : 'quests';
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

export const routeHref = (route: Route) => `#/${route}`;
