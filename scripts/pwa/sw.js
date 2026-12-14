/*
 * TarkovFieldbook's service worker: the app works without a network and starts fast. Made at build
 * time by scripts/pwa/plugin.ts, which puts in the version and the files of the build.
 *
 * - The app's files are saved when this version installs, and served from the save.
 * - The page itself and the game data come from the network first, so an update shows at once, and
 *   from the save when there is no network.
 * - Map pictures from the wiki are saved once opened (the newest 24); other wiki pictures only when
 *   the wiki lets the site read them, since a picture it may not read takes a lot of room.
 *
 * A new version takes over at once: the open page keeps the code it has, and the next start uses
 * the new one. The data comes from the network first anyway, so it is never older than it must be.
 * version.json, which names the newest build, is left to the network: an app left open reads it to
 * see that it should load again (src/app/updates.ts). So is the browser add-on's zip.
 *
 * A click on a notification (a hideout countdown that is done) shows the app.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const APP = `tfb-app-${VERSION}`;
const DATA = 'tfb-data';
const MAPS = 'tfb-maps';
const PICTURES = 'tfb-pictures';
const LIMITS = { [MAPS]: 24, [PICTURES]: 400 };
/** How long the network may take before the save answers instead, for the page and the data. */
const PATIENCE = 6000;

const scope = new URL(self.registration.scope);
const inScope = (url) => url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
const page = () => new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP)
      .then((cache) => cache.addAll(FILES.map((file) => new URL(file, scope).href)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('tfb-app-') && key !== APP) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === scope.origin && url.pathname === `${scope.pathname}version.json`) return;
  // The browser add-on's zip (src/app/morseKey.ts) too: it is new whenever the add-on is, and a
  // download the browser asks for as a page would be saved as the page.
  if (url.origin === scope.origin && url.pathname.endsWith('.zip')) return;
  if (inScope(url)) {
    // The page is asked of the server each time (it answers "not changed" when it is not): the
    // browser's own copy may be ten minutes old (GitHub Pages' max-age), and a new build would wait.
    if (request.mode === 'navigate') event.respondWith(fresh(new Request(request, { cache: 'no-cache' }), APP, page()));
    else if (url.pathname.startsWith(`${scope.pathname}data/`)) event.respondWith(fresh(request, DATA, url.origin + url.pathname));
    else event.respondWith(saved(request));
  } else if (url.hostname === 'static.wikia.nocookie.net') {
    event.respondWith(picture(request, /Interactive_Map_Base/i.test(url.pathname) ? MAPS : PICTURES));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const app = open.find((client) => inScope(new URL(client.url)));
      if (app) await app.focus();
      else await self.clients.openWindow(new URL('#/hideout', scope).href);
    })(),
  );
});

/** From the network, saved under `key`; from the save when the network fails or is slow. */
async function fresh(request, name, key) {
  const cache = await caches.open(name);
  const network = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(key, response.clone()).catch(() => undefined);
    return response;
  });
  // The network may fail after the save has answered; that is no error.
  network.catch(() => undefined);
  const late = new Promise((resolve) => setTimeout(() => resolve(undefined), PATIENCE));
  try {
    const first = await Promise.race([network, late]);
    if (first) return first;
    return (await cache.match(key)) ?? (await network);
  } catch {
    return (await cache.match(key)) ?? Response.error();
  }
}

/**
 * The app's own files: from the save, else from the network (and saved). Matched by address alone:
 * the browser asks for the code of a page opened later (the map, the goals, the Story) with an
 * Origin header, the save was made without one, and a server that answers "Vary: Origin" would
 * otherwise make those pages fail without a network.
 */
async function saved(request) {
  const hit = await caches.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(APP);
    await cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

/** A wiki picture: from the save, else from the network, saved when it may be. */
async function picture(request, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(request.url);
  if (hit) return hit;
  let response;
  try {
    response = await fetch(request);
  } catch {
    return Response.error();
  }
  // A picture the site may not read ("opaque") is only saved for maps: each takes a lot of room.
  if (response.ok || (response.type === 'opaque' && name === MAPS)) {
    try {
      await cache.put(request.url, response.clone());
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - LIMITS[name]))) await cache.delete(old);
    } catch {
      // The browser's room for saved files is full: the picture is shown, not saved.
    }
  }
  return response;
}
