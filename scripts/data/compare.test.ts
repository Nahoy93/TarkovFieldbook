import { describe, expect, it } from 'vitest';
import type { GameData, ItemData, MapData, Task } from '../../src/data/types.ts';
import { makeLevel, makeStation, makeTask } from '../../src/domain/testing.ts';
import { countTable, dropText, findDrops, itemCounts, mapCounts, questChanges, readChanges, rollChanges, snapshotCounts } from './compare.ts';
import { readPublished } from './published.ts';

const give = (id: string, description: string) => ({ id, type: 'giveItem', description, optional: false, mapIds: [] });
const snapshot = (tasks: Task[], extra: Partial<GameData> = {}): GameData =>
  ({
    meta: { mode: 'pvp', fetchedAt: '2026-12-13T04:17:00Z', source: 'wiki', lang: 'en', counts: { tasks: tasks.length, traders: 1, stations: 1, maps: 1 }, parts: {} },
    tasks,
    traders: [{ id: 'prapor', name: 'Prapor', levels: [] }],
    hideout: [makeStation('generator', [makeLevel(1), makeLevel(2)])],
    maps: [{ id: 'customs', name: 'Customs', bosses: [], extracts: [{ name: 'ZB-1011', faction: 'pmc' }], transits: [], keys: [], pictures: [] }],
    ...extra,
  }) as GameData;

describe('counts that must not drop', () => {
  const before = snapshot([makeTask('debut', { objectives: [give('debut-1', 'Hand over 2 Salewas')] }), makeTask('shortage')]);

  it('counts quests, objectives, traders, the hideout, maps and extracts', () => {
    expect(snapshotCounts(before)).toEqual({ quests: 2, objectives: 1, 'items to hand over': 0, traders: 1, stations: 1, 'hideout levels': 2, maps: 1, extracts: 1 });
  });

  it('finds what fell by more than 10 %, and what is gone', () => {
    const counts = { quests: 100, objectives: 300, 'markers on woods': 40 };
    expect(findDrops('pvp.json', counts, { quests: 91, objectives: 260 })).toEqual([
      { file: 'pvp.json', what: 'objectives', before: 300, after: 260 },
      { file: 'pvp.json', what: 'markers on woods', before: 40, after: 0 },
    ]);
    expect(dropText({ file: 'pvp.json', what: 'objectives', before: 300, after: 260 })).toBe('pvp.json: objectives 300 → 260 (−13 %)');
    // More is fine, and so is a new count.
    expect(findDrops('pvp.json', counts, { quests: 120, objectives: 300, 'markers on woods': 40, extracts: 9 })).toEqual([]);
  });

  it('counts each interactive map’s markers', () => {
    const maps = {
      fetchedAt: '',
      source: 'wiki',
      plans: [{ mapId: 'woods', markers: [{}, {}] }],
      pictures: { debut: [{ url: 'a' }] },
      pins: { debut: [{}, {}, {}] },
    } as unknown as MapData;
    expect(mapCounts(maps)).toEqual({ 'interactive maps': 1, 'quest pictures': 1, 'quest pins': 3, 'markers on woods': 2 });
  });

  it('counts the crafts, the trades and the items whose places are known', () => {
    const items = { fetchedAt: '', source: 'wiki', items: {}, found: { bolts: ['Toolbox'], salewa: ['Medcase'] }, crafts: [{}, {}, {}], barters: [{}] } as unknown as ItemData;
    expect(itemCounts(items)).toEqual({ crafts: 3, 'barter trades': 1, 'items with places': 2 });
  });

  it('shows the counts in a table, the drops in bold', () => {
    expect(countTable('pvp.json', { quests: 10 }, { quests: 5 }, [{ file: 'pvp.json', what: 'quests', before: 10, after: 5 }])).toBe(
      '#### pvp.json\n\n| | Published | New |\n| --- | ---: | ---: |\n| quests | 10 | **5** |\n',
    );
  });
});

describe('what changed in the quests', () => {
  const debut = makeTask('debut', { name: 'Debut', minLevel: 1, objectives: [give('debut-1', 'Hand over 2 Salewas')] });
  const shortage = makeTask('shortage', { name: 'Shortage' });
  const before = snapshot([debut, shortage]);

  it('lists new, changed and removed quests, and what changed', () => {
    const after = snapshot([
      { ...debut, minLevel: 2, objectives: [give('debut-1', 'Hand over 3 Salewas')] },
      makeTask('immunity', { name: 'Immunity' }),
    ]);
    expect(questChanges(before, after)).toEqual({
      added: [{ id: 'immunity', name: 'Immunity' }],
      changed: [{ id: 'debut', name: 'Debut', what: ['objectives', 'level'] }],
      removed: [{ id: 'shortage', name: 'Shortage' }],
    });
    // Data made another way is compared only for new and removed quests.
    expect(questChanges(before, after, false).changed).toEqual([]);
  });

  it('does not see a change in what the build adds to an objective', () => {
    const after = snapshot([{ ...debut, objectives: [{ ...give('debut-1', 'Hand over 2 Salewas'), itemText: 'Hand over 2 Salewas', count: 2 }] }, shortage]);
    expect(questChanges(before, after)).toEqual({ added: [], changed: [], removed: [] });
  });

  it('keeps 14 days, newest first, and puts a day’s runs together', () => {
    const old = [
      { date: '2026-12-13', added: [{ id: 'a', name: 'A' }], changed: [{ id: 'b', name: 'B', what: ['level' as const] }], removed: [] },
      { date: '2026-11-30', added: [{ id: 'c', name: 'C' }], changed: [], removed: [] },
      { date: '2026-11-29', added: [{ id: 'gone', name: 'Too old' }], changed: [], removed: [] },
    ];
    const today = { added: [{ id: 'd', name: 'D' }], changed: [{ id: 'b', name: 'B', what: ['objectives' as const] }], removed: [{ id: 'a', name: 'A' }] };
    expect(rollChanges(old, today, '2026-12-13')).toEqual([
      // A came and went the same day; B changed twice.
      { date: '2026-12-13', added: [{ id: 'd', name: 'D' }], changed: [{ id: 'b', name: 'B', what: ['level', 'objectives'] }], removed: [] },
      { date: '2026-11-30', added: [{ id: 'c', name: 'C' }], changed: [], removed: [] },
    ]);
    // A day without changes adds nothing.
    expect(rollChanges(old.slice(1, 2), { added: [], changed: [], removed: [] }, '2026-12-13')).toEqual(old.slice(1, 2));
  });

  it('reads the published list, leaving out anything malformed', () => {
    expect(
      readChanges([
        { date: '2026-12-13', added: [{ id: 'a', name: 'A' }, { id: 1 }], changed: [{ id: 'b', name: 'B', what: ['level', 'weather'] }], removed: 'x' },
        { date: 'yesterday', added: [] },
        null,
      ]),
    ).toEqual([{ date: '2026-12-13', added: [{ id: 'a', name: 'A' }], changed: [{ id: 'b', name: 'B', what: ['level'] }], removed: [] }]);
    expect(readChanges(undefined)).toEqual([]);
  });
});

describe('the published data', () => {
  it('reads what it can, and not the sample pages', async () => {
    const pvp = snapshot([makeTask('debut')]);
    const files: Record<string, unknown> = {
      'https://site/data/pvp.json': pvp,
      'https://site/data/pve.json': { ...pvp, meta: { ...pvp.meta, source: 'fixtures' } },
      'https://site/data/maps.json': { fetchedAt: '', source: 'wiki', plans: [], pictures: {}, pins: {} },
      'https://site/data/items.json': { fetchedAt: '', source: 'wiki', items: {}, found: {}, crafts: [], barters: [] },
      'https://site/data/game-ids.json': { tasks: { '5936d90786f7742b1420ba5b': 'debut' } },
    };
    const lines: string[] = [];
    const published = await readPublished(
      'https://site/data',
      ['pvp', 'pve', 'seasonal'],
      async (url) => {
        if (!(url in files)) throw new Error('HTTP 404');
        return files[url];
      },
      (line) => lines.push(line),
    );
    expect(Object.keys(published.snapshots)).toEqual(['pvp']);
    expect(published.maps?.plans).toEqual([]);
    expect(published.items?.crafts).toEqual([]);
    expect(published.gameIds).toEqual({ '5936d90786f7742b1420ba5b': 'debut' });
    expect(lines).toEqual(['  could not read the published seasonal.json: HTTP 404']);
  });
});
