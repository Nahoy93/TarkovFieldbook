import { describe, expect, it } from 'vitest';
import en from './en.ts';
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
});
