import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PUBLIC_FILES, workerSource } from './plugin.ts';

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

  it('has a new version when the built files change, and the same when they do not', () => {
    const a = versionOf(workerSource(template, ['assets/index-abc.js']));
    expect(a).toMatch(/^[0-9a-f]{12}$/);
    expect(versionOf(workerSource(template, ['assets/index-abc.js']))).toBe(a);
    expect(versionOf(workerSource(template, ['assets/index-def.js']))).not.toBe(a);
  });

  it('is a script the browser can run', () => {
    expect(() => new Function(workerSource(template, ['assets/index-abc.js']))).not.toThrow();
  });
});
