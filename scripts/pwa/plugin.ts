/**
 * Makes the service worker (sw.js, from scripts/pwa/sw.js) at build time: the files of the build that
 * it saves when it installs, and a version that changes when they do. The game data is not among
 * them: the worker saves it as the app reads it (see sw.js).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), 'sw.js');

/** Files of public/ that the app needs to start without a network. */
export const PUBLIC_FILES = ['favicon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

/** The worker's source for a build with these files: the page first, then the rest in order. */
export function workerSource(template: string, built: string[]): string {
  const files = ['index.html', ...PUBLIC_FILES, ...built.filter((f) => f !== 'index.html' && !f.endsWith('.map')).sort()];
  const version = createHash('sha256').update(template).update(files.join('\n')).digest('hex').slice(0, 12);
  return template.replace("'__VERSION__'", JSON.stringify(version)).replace('__FILES__', JSON.stringify(files));
}

export const serviceWorker = (): Plugin => ({
  name: 'tfb-service-worker',
  apply: 'build',
  generateBundle(_options, bundle) {
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: workerSource(readFileSync(TEMPLATE, 'utf8'), Object.keys(bundle)) });
  },
});
