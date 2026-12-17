/**
 * The site for the tests: the app as it will be published, built from this checkout and served on
 * this computer under the same path as the real one (/TarkovFieldbook/). A test can take it off
 * the network and put it back.
 */
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const BASE = '/TarkovFieldbook/';
/** Where the built site goes (not the repository's own dist). */
export const BUILT = join(REPO, 'desktop', 'target', 'e2e-site');
/**
 * The sync server the test site is built for: one on this computer (sync.mjs). Its address is fixed
 * when the site is built, so its port is the same in every run. A site takes a sync server that is
 * not https only under the name "localhost".
 */
export const SYNC_PORT = 4690;
export const SYNC_URL = `http://localhost:${SYNC_PORT}`;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
};

/** Builds the site into BUILT (with the game data's fixtures when no data was fetched), with the tests' sync server as its own. */
export function buildSite() {
  const env = { ...process.env, BASE_PATH: BASE, VITE_SYNC_URL: SYNC_URL };
  const run = (args) => {
    const done = spawnSync('npx', args, { cwd: REPO, env, stdio: 'inherit', shell: process.platform === 'win32' });
    if (done.status !== 0) throw new Error(`npx ${args.join(' ')} failed`);
  };
  if (!existsSync(join(REPO, 'public', 'data', 'maps.json'))) run(['node', 'scripts/fetch-data.ts', '--fixtures']);
  run(['vite', 'build', '--outDir', BUILT, '--emptyOutDir']);
}

/** Serves BUILT under BASE on a free port of this computer. */
export async function serveSite() {
  let online = true;
  const server = createServer((request, response) => {
    if (!online) {
      request.socket.destroy();
      return;
    }
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (!path.startsWith(BASE)) {
      // Another page of the same origin, which is not the app.
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><title>Elsewhere</title><p>Not the app.</p>');
      return;
    }
    const file = normalize(join(BUILT, path.slice(BASE.length) || 'index.html'));
    if (!file.startsWith(BUILT + sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404).end('Not found');
      return;
    }
    const headers = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' };
    // The tests stay off the network: the page may show only its own pictures, not the wiki's.
    if (extname(file) === '.html') headers['content-security-policy'] = "img-src 'self' data: blob:";
    response.writeHead(200, headers);
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    url: `${origin}${BASE}`,
    /** Takes the site off the network (requests are dropped), or puts it back. */
    online: (on) => {
      online = on;
    },
    close: () => new Promise((done) => server.close(done)),
  };
}
