import { parse } from 'graphql';
import { describe, expect, it } from 'vitest';
import { PARTS, buildQuery } from './queries.ts';

describe('queries', () => {
  it('are valid GraphQL for both game modes', () => {
    for (const part of PARTS) {
      for (const fields of part.fields) {
        for (const mode of ['pvp', 'pve'] as const) {
          expect(() => parse(buildQuery(part, fields, mode)), part.name).not.toThrow();
        }
      }
    }
  });

  it('ask for the right game mode', () => {
    const [tasks] = PARTS;
    expect(buildQuery(tasks, tasks.fields[0], 'pvp')).toContain('tasks(lang: en, gameMode: regular)');
    expect(buildQuery(tasks, tasks.fields[0], 'pve')).toContain('tasks(lang: en, gameMode: pve)');
  });

  it('have one required part per root, listed before its optional parts', () => {
    const seen = new Set<string>();
    for (const part of PARTS) {
      if (!part.optional) {
        expect(seen.has(part.root), part.name).toBe(false);
        seen.add(part.root);
      } else {
        expect(seen.has(part.root), part.name).toBe(true);
      }
    }
    expect([...seen].sort()).toEqual(['hideoutStations', 'maps', 'tasks', 'traders']);
  });
});
