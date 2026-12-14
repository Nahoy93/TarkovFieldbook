import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PUBLIC_FILES, VERSION_FILE, versionFile, workerSource } from './plugin.ts';

const template = readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
const filesOf = (source: string) => JSON.parse(/const FILES = (\[.*\]);/.exec(source)?.[1] ?? '[]') as string[];
const versionOf = (source: string) => /const VERSION = "([0-9a-f]+)";/.exec(source)?.[1];

describe('the service worker made at build time', () => {
  it('saves the page, the public files the app starts with and the built files', () => {
    const source = workerSource(template, ['assets/index-abc.js', 'index.html', 'assets/index-abc.css', 'assets/index-abc.js.map']);
    expect(filesOf(source)).toEqual(['index.html', ...PUBLIC_FILES, 'assets/index-abc.css', 'assets/index-abc.js']);
    expect(source).not.toContain('__FILES__');
    expect(source).not.toContain('__VERSION__');
    // No game data: the worker saves it as the app reads it.
    expect(filesOf(source).some((f) => f.startsWith('data/'))).toBe(false);
  });

  it('never saves version.json, which an app left open reads to see that a newer build is out', () => {
    const source = workerSource(template, ['assets/index-abc.js', VERSION_FILE]);
    expect(filesOf(source)).not.toContain(VERSION_FILE);
    // The worker leaves it to the network.
    expect(source).toContain('version.json`) return;');
    expect(JSON.parse(versionFile('mj5k2p1q'))).toEqual({ build: 'mj5k2p1q' });
  });

  it('has a new version when the built files change, and the same when they do not', () => {
    const a = versionOf(workerSource(template, ['assets/index-abc.js']));
    expect(a).toMatch(/^[0-9a-f]{12}$/);
    expect(versionOf(workerSource(template, ['assets/index-abc.js']))).toBe(a);
    expect(versionOf(workerSource(template, ['assets/index-def.js']))).not.toBe(a);
  });

  it('is a script the browser can run', () => {
    expect(() => new Function(workerSource(template, ['assets/index-abc.js']))).not.toThrow();
  });

  it("leaves the browser add-on's zip to the network, also when the browser asks for it as a page", () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const self = { registration: { scope: 'https://x.test/app/' }, addEventListener: (type: string, on: (event: unknown) => void) => (listeners[type] = on) };
    const caches = { match: async () => new Response('saved'), open: async () => ({ put: async () => undefined }) };
    new Function('self', 'caches', workerSource(template, ['assets/index-abc.js']))(self, caches);
    const answered = (url: string, mode: string) => {
      let answer = false;
      listeners.fetch({ request: { method: 'GET', url, mode }, respondWith: () => (answer = true) });
      return answer;
    };
    expect(answered('https://x.test/app/tarkovfieldbook-morse.zip', 'navigate')).toBe(false);
    expect(answered('https://x.test/app/tarkovfieldbook-morse.zip', 'no-cors')).toBe(false);
    // The app's own files are answered from the save.
    expect(answered('https://x.test/app/assets/index-abc.js', 'cors')).toBe(true);
  });
});
