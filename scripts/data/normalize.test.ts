import { describe, expect, it } from 'vitest';
import { fixtureData } from './fixtures.ts';
import { normalizeGameData, normalizeMap, normalizeStation, normalizeTask } from './normalize.ts';

describe('normalizeTask', () => {
  it('maps tarkov.dev fields to the app shape', () => {
    const task = normalizeTask({
      id: 't1',
      name: 'Textile - Part 1',
      trader: { id: 'ragman', name: 'Ragman' },
      map: null,
      experience: 5200,
      minPlayerLevel: 0,
      kappaRequired: true,
      factionName: 'USEC',
      taskRequirements: [{ task: { id: 't0' }, status: ['Complete', 'Failed'] }, { task: null, status: ['complete'] }],
      traderRequirements: [{ trader: { id: 'ragman' }, requirementType: 'level', compareMethod: '>=', value: 2 }],
      neededKeys: [{ keys: [{ id: 'k', name: 'Key' }, null], map: { id: 'customs' } }, { keys: [], map: null }],
      objectives: [
        {
          id: 'o1',
          type: 'giveItem',
          description: 'Hand over 2 fabric',
          optional: null,
          maps: [],
          item: { id: 'ripstop', name: 'Ripstop fabric', iconLink: 'https://example.test/i.webp' },
          count: 2,
          foundInRaid: true,
        },
      ],
      finishRewards: {
        traderStanding: [{ trader: { id: 'ragman' }, standing: 0.04 }, { trader: { id: 'prapor' }, standing: 0 }],
        items: [{ item: { id: 'roubles', name: 'Roubles' }, count: 45000 }],
        offerUnlock: [{ trader: { id: 'ragman' }, level: 2, item: null }],
        skillLevelReward: [],
        traderUnlock: [],
      },
    });

    expect(task).toMatchObject({
      id: 't1',
      traderId: 'ragman',
      mapId: null,
      minLevel: 1,
      faction: 'usec',
      kappa: true,
      lightkeeper: false,
      requires: [{ taskId: 't0', status: ['complete', 'failed'] }],
      traderRequirements: [{ traderId: 'ragman', type: 'level', compare: '>=', value: 2 }],
      keys: [{ mapId: 'customs', keys: [{ id: 'k', name: 'Key' }] }],
      rewards: { xp: 5200, standing: [{ traderId: 'ragman', value: 0.04 }], offers: [] },
    });
    expect(task?.objectives[0]).toEqual({
      id: 'o1',
      type: 'giveItem',
      description: 'Hand over 2 fabric',
      optional: false,
      mapIds: [],
      items: [{ id: 'ripstop', name: 'Ripstop fabric', icon: 'https://example.test/i.webp' }],
      count: 2,
      foundInRaid: true,
    });
  });

  it('skips tasks without id, name or trader and defaults missing parts', () => {
    expect(normalizeTask({ id: 'x', name: 'No trader' })).toBeUndefined();
    const task = normalizeTask({ id: 'x', name: 'Bare', trader: { id: 'prapor' } });
    expect(task).toMatchObject({ faction: 'any', requires: [], keys: [], objectives: [], rewards: { xp: 0, items: [] } });
  });
});

describe('normalizeStation and normalizeMap', () => {
  it('reads found-in-raid from item attributes and sorts levels', () => {
    const station = normalizeStation({
      id: 's',
      name: 'Medstation',
      levels: [
        { level: 2, itemRequirements: [{ item: { id: 'a', name: 'A' }, count: 1 }] },
        {
          level: 1,
          itemRequirements: [
            { item: { id: 'b', name: 'B' }, count: 2, attributes: [{ type: 'foundInRaid', value: 'true' }] },
          ],
          traderRequirements: [{ trader: { id: 'therapist' }, level: 2 }],
        },
      ],
    });
    expect(station?.levels.map((l) => l.level)).toEqual([1, 2]);
    expect(station?.levels[0].items).toEqual([{ item: { id: 'b', name: 'B' }, count: 2, foundInRaid: true }]);
    expect(station?.levels[0].traders).toEqual([{ traderId: 'therapist', level: 2 }]);
  });

  it('keeps only hidden stashes from the loot containers', () => {
    const map = normalizeMap({
      id: 'm',
      name: 'Woods',
      lootContainers: [
        { lootContainer: { name: 'Buried barrel cache' }, position: { x: 1, y: 2, z: 3 } },
        { lootContainer: { name: 'Weapon box' }, position: { x: 1, y: 2, z: 3 } },
      ],
      extracts: [{ id: 'e', name: 'Outskirts', faction: 'PMC', position: { x: 1, y: null, z: 0 } }],
    });
    expect(map?.stashes).toEqual([{ name: 'Buried barrel cache', position: { x: 1, y: 2, z: 3 } }]);
    expect(map?.extracts).toEqual([{ id: 'e', name: 'Outskirts', faction: 'pmc' }]);
  });
});

describe('fixtures', () => {
  it('normalize into a complete snapshot', () => {
    const data = fixtureData('pve');
    expect(data.meta).toMatchObject({ mode: 'pve', source: 'fixtures', lang: 'en' });
    expect(data.meta.counts).toEqual({ tasks: 14, traders: 7, stations: 4, maps: 3 });

    const ids = new Set(data.tasks.map((t) => t.id));
    for (const task of data.tasks) {
      for (const req of task.requires) expect(ids.has(req.taskId), `${task.id} -> ${req.taskId}`).toBe(true);
    }
    const stations = new Set(data.hideout.map((s) => s.id));
    for (const station of data.hideout) {
      for (const level of station.levels) {
        for (const req of level.stations) expect(stations.has(req.stationId), req.stationId).toBe(true);
      }
    }
    expect(data.tasks.filter((t) => t.faction !== 'any').map((t) => t.faction).sort()).toEqual(['bear', 'usec']);
  });
});

describe('normalizeGameData', () => {
  const meta = { mode: 'pvp' as const, source: 'tarkov.dev' as const, lang: 'en', fetchedAt: '', parts: {} };

  it('treats fields that are not lists as empty', () => {
    const data = normalizeGameData(
      { tasks: [{ id: 't', name: 'T', trader: { id: 'p' }, objectives: { a: 1 }, taskRequirements: 'complete' }], traders: [], hideoutStations: [], maps: [] },
      meta,
    );
    expect(data.tasks[0]).toMatchObject({ objectives: [], requires: [] });
  });

  it('keeps unlock conditions it cannot check', () => {
    const task = {
      id: 't',
      name: 'T',
      trader: { id: 'p' },
      otherRequirements: [
        { type: 'globalVariable', variableId: 'v1', compareMethod: '>=', value: 3 },
        { type: 'dialogue', traders: [{ id: 'p' }] },
      ],
    };
    const data = normalizeGameData({ tasks: [task], traders: [], hideoutStations: [], maps: [] }, meta);
    expect(data.tasks[0].progress).toEqual([
      { type: 'globalVariable', variableId: 'v1', compare: '>=', value: 3, traderIds: [] },
      { type: 'dialogue', traderIds: ['p'] },
    ]);
  });

  it('names the record when one cannot be read', () => {
    const tasks = [{ id: 'broken', name: 'T', trader: { id: 'p' }, taskRequirements: [{ task: { id: 'x' }, status: [1] }] }];
    expect(() => normalizeGameData({ tasks, traders: [], hideoutStations: [], maps: [] }, meta)).toThrow(/^task broken: /);
  });
});
