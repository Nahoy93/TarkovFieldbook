import { describe, expect, it } from 'vitest';
import type { GameData, GameMode } from '../src/data/types.ts';
import hideoutStations from '../fixtures/raw/hideoutStations.json' with { type: 'json' };
import maps from '../fixtures/raw/maps.json' with { type: 'json' };
import tasks from '../fixtures/raw/tasks.json' with { type: 'json' };
import traders from '../fixtures/raw/traders.json' with { type: 'json' };
import { fixtureData, fixtureWikiGet } from './data/fixtures.ts';
import { HttpError } from './data/http.ts';
import { JSON_BASE } from './data/json-api.ts';
import { serve, toJsonApi } from './data/json-api.testing.ts';
import { addWiki, fetchLive, untranslatedTexts } from './fetch-data.ts';

const docs = () => toJsonApi({ tasks, traders, hideoutStations, maps });

/** Game data without meta and icons, for comparing the live path with the sample data. */
const content = (data: GameData) =>
  JSON.parse(JSON.stringify({ ...data, meta: null }, (key, value: unknown) => (key === 'icon' ? undefined : value)));

const quiet = { base: JSON_BASE, log: () => {}, layout: false };

const hex = (n: number) => n.toString(16).padStart(24, '0');

/** The smallest usable dataset, with real-looking ids, for the translation checks. */
const tiny = () => ({
  traders: { data: { [hex(1)]: { name: `${hex(1)} Nickname`, levels: [{ level: 1 }] } }, translations: ['$.data.*.name'] },
  traders_en: { [`${hex(1)} Nickname`]: 'Prapor' },
  items: { data: {} },
  items_en: {},
  maps: { data: { maps: [{ id: hex(2), name: `${hex(2)} Name`, normalizedName: 'customs' }] } },
  maps_en: {},
  hideout: { data: { [hex(3)]: { name: `${hex(3)} Name`, levels: [{ level: 1 }] } } },
  hideout_en: { [`${hex(3)} Name`]: 'Generator' },
  tasks: {
    data: { tasks: [{ id: hex(4), name: `${hex(4)} name`, trader: hex(1), objectives: [] }] },
    translations: ['$.data.tasks.*.name'],
  },
  tasks_en: { [`${hex(4)} name`]: 'Debut' },
});

describe('fetchLive', () => {
  it('reads json.tarkov.dev into the same data as the sample source', async () => {
    const api = serve(docs(), 'pvp');
    const data = await fetchLive('pvp', { get: api.get, ...quiet });

    expect(content(data)).toEqual(content(fixtureData('pvp')));
    expect(data.meta).toMatchObject({ mode: 'pvp', source: 'tarkov.dev', lang: 'en', counts: { tasks: 15, traders: 7, stations: 4, maps: 3 } });
    expect(Object.values(data.meta.parts).every((status) => status.startsWith('ok'))).toBe(true);
    expect(data.meta.parts).toMatchObject({ references: 'ok', texts: 'ok' });
    expect(api.seen).toContain(`${JSON_BASE}/regular/tasks`);
    expect(api.seen).toContain(`${JSON_BASE}/regular/tasks_en`);
  });

  it('uses the pve folder, and fills in icons from the asset host', async () => {
    const api = serve(docs(), 'pve');
    const data = await fetchLive('pve', { get: api.get, ...quiet });
    expect(api.seen.every((url) => url.startsWith(`${JSON_BASE}/pve/`))).toBe(true);
    const key = data.tasks.flatMap((t) => t.keys.flatMap((k) => k.keys))[0];
    expect(key.icon).toBe(`https://assets.tarkov.dev/${key.id}-icon.webp`);
  });

  it('falls back to .json addresses', async () => {
    const served = Object.fromEntries(Object.entries(docs()).map(([name, doc]) => [`${name}.json`, doc]));
    const api = serve(served, 'pvp');
    const data = await fetchLive('pvp', { get: api.get, ...quiet });
    expect(data.meta.counts.tasks).toBe(15);
  });

  it('keeps going without items, using ids as item names', async () => {
    const { items: _items, ...rest } = docs();
    const data = await fetchLive('pvp', { get: serve(rest, 'pvp').get, ...quiet });
    expect(data.meta.parts.items).toMatch(/^failed: HTTP 404/);
    expect(data.tasks.length).toBe(15);
    const reward = data.tasks.flatMap((t) => t.rewards.items)[0];
    expect(reward.item.name).toBe(reward.item.id);
  });

  it('fails when a required dataset is missing', async () => {
    const { hideout: _hideout, ...rest } = docs();
    await expect(fetchLive('pvp', { get: serve(rest, 'pvp').get, ...quiet })).rejects.toThrow('could not read "hideout": HTTP 404');
  });

  it('fails with the layout it saw when records are not recognised', async () => {
    const renamed = { ...docs(), tasks: { data: { quests: [{ id: 'x', title: 'X' }] } } };
    await expect(fetchLive('pvp', { get: serve(renamed, 'pvp').get, ...quiet })).rejects.toThrow(/no tasks found[\s\S]*tasks: top: data; data.quests: 1 listed \(id title\)/);
  });

  it('fails when task names were not translated, and counts other untranslated texts', async () => {
    const untranslated = { ...tiny(), tasks_en: {} };
    await expect(fetchLive('pvp', { get: serve(untranslated, 'pvp').get, ...quiet })).rejects.toThrow('task names were not translated (1 of 1)');

    const data = await fetchLive('pvp', { get: serve(tiny(), 'pvp').get, ...quiet });
    expect(data.tasks[0].name).toBe('Debut');
    expect(data.meta.parts.texts).toBe('ok, 1 untranslated');

    const { traders_en: _traders, ...noTraderTexts } = tiny();
    const partial = await fetchLive('pvp', { get: serve(noTraderTexts, 'pvp').get, ...quiet });
    expect(partial.meta.parts.traders).toMatch(/^ok, no language file \(HTTP 404/);
    expect(partial.meta.parts.texts).toBe('ok, 2 untranslated');
  });

  it('passes on errors other than 404', async () => {
    const get = async (url: string) => {
      if (url.includes('maps')) throw new HttpError(403, `HTTP 403 for ${url}: Forbidden`);
      return serve(docs(), 'pvp').get(url);
    };
    await expect(fetchLive('pvp', { get, ...quiet })).rejects.toThrow('could not read "maps": HTTP 403');
  });
});

describe('untranslatedTexts', () => {
  it('counts text fields that still hold translation keys, not ids', () => {
    expect(
      untranslatedTexts({
        id: hex(1),
        name: `${hex(1)} Name`,
        objectives: [{ id: hex(2), description: hex(2) }, { description: 'Find the item' }],
        mapId: hex(3),
      }),
    ).toBe(2);
  });
});

describe('addWiki', () => {
  const today = '2026-11-28';
  const live = (mode: GameMode): GameData => {
    const data = fixtureData(mode);
    return { ...data, meta: { ...data.meta, source: 'tarkov.dev' } };
  };
  const options = { log: () => {}, today, pause: async () => {} };

  it('reads the wiki once for the live snapshots, and the sample pages for sample snapshots', async () => {
    const wiki = fixtureWikiGet();
    const seen: string[] = [];
    const get = async (url: string) => {
      seen.push(url);
      return wiki(url);
    };
    const snapshots = new Map<GameMode, GameData>([
      ['pvp', live('pvp')],
      ['seasonal', live('seasonal')],
      ['pve', fixtureData('pve')],
    ]);
    const out = await addWiki(snapshots, { ...options, get });

    expect(seen.filter((url) => url.includes('cmtitle=Category%3AQuests'))).toHaveLength(1);
    expect(out.get('pvp')?.meta.parts.wiki).toBe('ok, 14 quests matched, 1 removed, 0 added, 0 events');
    expect(out.get('seasonal')?.meta.parts.wiki).toBe('ok, 14 quests matched, 1 removed, 4 added, 2 events');
    expect(out.get('pve')?.wiki?.removed).toEqual(['Sanitary Standards - Part 2']);
    expect(out.get('pve')?.tasks.some((t) => t.id === 'sanitary-standards-2')).toBe(false);
  });

  it('keeps a snapshot without the wiki when the wiki cannot be read', async () => {
    const get = async (url: string) => {
      throw new HttpError(503, `HTTP 503 for ${url}: Service Unavailable`);
    };
    const data = live('pvp');
    const out = await addWiki(new Map([['pvp', data]]), { ...options, get });
    expect(out.get('pvp')?.meta.parts.wiki).toMatch(/^failed: HTTP 503 for https:\/\/escapefromtarkov\.fandom\.com\/api\.php/);
    expect(out.get('pvp')?.tasks).toEqual(data.tasks);
    expect(out.get('pvp')?.events).toBeUndefined();
  });
});
