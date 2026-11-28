import { describe, expect, it } from 'vitest';
import { dictionaryOf, parsePath, translateDocument } from './translate.ts';

describe('parsePath', () => {
  it('reads the JSONPath forms used for translations', () => {
    expect(parsePath('$.data.tasks[*].name')).toEqual([
      { kind: 'key', key: 'data' },
      { kind: 'key', key: 'tasks' },
      { kind: 'all' },
      { kind: 'key', key: 'name' },
    ]);
    expect(parsePath("$.data.*['name'][0]")).toEqual([
      { kind: 'key', key: 'data' },
      { kind: 'all' },
      { kind: 'key', key: 'name' },
      { kind: 'index', index: 0 },
    ]);
    expect(parsePath('$..description')).toEqual([{ kind: 'deep', key: 'description' }]);
    expect(parsePath("$.data.tasks.*['startRewards','finishRewards'][*].name")).toEqual([
      { kind: 'key', key: 'data' },
      { kind: 'key', key: 'tasks' },
      { kind: 'all' },
      { kind: 'keys', keys: ['startRewards', 'finishRewards'] },
      { kind: 'all' },
      { kind: 'key', key: 'name' },
    ]);
    expect(parsePath('$.data.tasks[?(@.id)].name')).toBeNull();
  });
});

describe('dictionaryOf', () => {
  it('accepts flat and nested language files', () => {
    expect([...dictionaryOf({ 'a Name': 'A' })]).toEqual([['a Name', 'A']]);
    expect([...dictionaryOf({ data: { tasks: { 't Name': 'Debut' } }, updated: 1 })]).toEqual([['t Name', 'Debut']]);
  });
});

describe('translateDocument', () => {
  it('replaces keys at the listed paths, in arrays and keyed objects', () => {
    const doc = {
      translations: ['$.data.tasks[*].name', '$.data.tasks[*].objectives[*].description', '$.data.traders.*.name'],
      data: {
        tasks: [{ id: 't', name: 't name', objectives: [{ id: 'o', description: 'o description' }] }],
        traders: { prapor: { id: 'prapor', name: 'prapor' } },
      },
    };
    const dict = dictionaryOf({ 't name': 'Debut', 'o description': 'Eliminate 5 Scavs', prapor: 'Prapor' });
    expect(translateDocument(doc, dict)).toEqual({ applied: 3, unsupported: [] });
    expect(doc.data.tasks[0]).toEqual({ id: 't', name: 'Debut', objectives: [{ id: 'o', description: 'Eliminate 5 Scavs' }] });
    expect(doc.data.traders.prapor).toEqual({ id: 'prapor', name: 'Prapor' });
  });

  it('also translates key-looking strings the list misses, but never plain ids', () => {
    const doc = { data: { maps: [{ id: 'customs', name: 'customs Name', extracts: [{ name: 'e1 Name', faction: 'pmc' }] }] } };
    const dict = dictionaryOf({ 'customs Name': 'Customs', 'e1 Name': 'ZB-1011', customs: 'WRONG', pmc: 'WRONG' });
    const result = translateDocument(doc, dict);
    expect(result.applied).toBe(2);
    expect(doc.data.maps[0]).toEqual({ id: 'customs', name: 'Customs', extracts: [{ name: 'ZB-1011', faction: 'pmc' }] });
  });

  it('reports paths it cannot read', () => {
    expect(translateDocument({ translations: ['data.x', 5] }, new Map()).unsupported).toEqual(['data.x', '5']);
  });
});
