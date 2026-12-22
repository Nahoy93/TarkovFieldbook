import { describe, expect, it } from 'vitest';
import en from './en.ts';
import { shellTexts } from './index.ts';
import sv from './sv.ts';

const keys = (value: object, prefix = ''): string[] =>
  Object.entries(value).flatMap(([key, v]) =>
    typeof v === 'object' && v !== null ? keys(v, `${prefix}${key}.`) : [`${prefix}${key}`],
  );

const placeholders = (text: string) => [...text.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  it('have the same keys in Swedish and English', () => {
    expect(keys(sv)).toEqual(keys(en));
  });

  it('use the same placeholders in both languages', () => {
    const get = (obj: object, path: string) =>
      path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], obj) as string;
    for (const key of keys(en)) {
      expect(placeholders(get(sv, key)), key).toEqual(placeholders(get(en, key)));
    }
  });

  it('have a text for the browser wherever the Windows app has one of its own', () => {
    const get = (obj: object, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);
    for (const [name, texts] of Object.entries({ en, sv })) {
      const shell = shellTexts(texts);
      for (const key of keys(texts.desktop.instead)) {
        expect(typeof get(texts, key), `${name}: ${key}`).toBe('string');
        expect(get(shell, key), `${name}: ${key}`).toBe(get(texts.desktop.instead, key));
        // The app's own wording does not speak of a browser.
        expect(get(shell, key), `${name}: ${key}`).not.toMatch(/browser|webbläsare|Chrome|Edge/i);
      }
      // Everything else reads as it does in a browser, and the texts themselves are left as they were.
      expect(shell.nav).toEqual(texts.nav);
      expect(shell.import.logsTitle).toBe(texts.import.logsTitle);
      expect(texts.import.intro).not.toBe(texts.desktop.instead.import.intro);
    }
  });
});
