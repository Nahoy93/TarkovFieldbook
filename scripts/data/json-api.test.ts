import { describe, expect, it } from 'vitest';
import { adaptJsonApi, collection, datasetUrl, describeLayout } from './json-api.ts';
import { normalizeGameData } from './normalize.ts';

describe('datasetUrl', () => {
  it('maps the game mode to the folder and adds the language suffix', () => {
    expect(datasetUrl('https://json.tarkov.dev', 'pvp', 'tasks')).toBe('https://json.tarkov.dev/regular/tasks');
    expect(datasetUrl('https://json.tarkov.dev', 'pve', 'maps', 'en')).toBe('https://json.tarkov.dev/pve/maps_en');
  });
});

describe('collection', () => {
  const named = (r: Record<string, unknown>) => typeof r.name === 'string';

  it('reads a named list, a named keyed object or a keyed data root', () => {
    expect(collection({ data: { tasks: [{ id: 'a', name: 'A' }] } }, ['tasks'], named)).toEqual([{ id: 'a', name: 'A' }]);
    expect(collection({ data: { tasks: { a: { name: 'A' } } } }, ['tasks'], named)).toEqual([{ id: 'a', name: 'A' }]);
    expect(collection({ data: { a: { name: 'A' }, b: { title: 'B' } } }, ['traders'], named)).toEqual([{ id: 'a', name: 'A' }]);
  });

  it('keeps an id stored inside a keyed record', () => {
    expect(collection({ data: { key: { id: 'real', name: 'A' } } }, [], named)).toEqual([{ id: 'real', name: 'A' }]);
  });
});

describe('adaptJsonApi', () => {
  const docs = {
    traders: { data: { prapor: { name: 'Prapor', levels: [{ level: 1 }] } } },
    items: { data: { pso: { name: 'PSO mount', shortName: 'PSO', iconLink: 'https://img/pso.webp' } } },
    maps: { data: { maps: [{ id: 'customs', name: 'Customs', normalizedName: 'customs', bosses: [{ id: 'reshala', spawnChance: 0.3 }] }], mobs: { reshala: { name: 'Reshala' } } } },
    hideout: { data: {} },
    tasks: {
      data: {
        tasks: [
          {
            id: 't1',
            name: 'Debut',
            trader_id: 'prapor',
            location_id: 'customs',
            objectives: [
              { id: 'o1', type: 'giveItem', item: 'pso', count: 1 },
              { id: 'o2', type: 'giveQuestItem', item: 'watch' },
              { id: 'o3', type: 'giveItem', items: ['missing-item'] },
            ],
            finishRewards: { traderStanding: [{ trader: 'prapor', standing: 0.02 }], traderUnlock: ['jaeger'] },
          },
        ],
        questItems: { watch: { name: 'Pocket watch' } },
      },
    },
  };

  it('resolves ids under alternative key names', () => {
    const { raw, found } = adaptJsonApi(docs);
    const task = raw.tasks[0] as Record<string, any>;
    expect(task.trader).toEqual({ id: 'prapor', name: 'Prapor' });
    expect(task.map).toEqual({ id: 'customs', name: 'Customs' });
    expect(task.objectives[0].items).toEqual([{ id: 'pso', name: 'PSO mount', shortName: 'PSO', iconLink: 'https://img/pso.webp' }]);
    expect(task.objectives[1].items).toEqual([]);
    expect(task.objectives[1].questItem).toMatchObject({ id: 'watch', name: 'Pocket watch' });
    expect(task.finishRewards.traderStanding[0].trader).toEqual({ id: 'prapor' });
    expect((raw.maps[0] as Record<string, any>).bosses[0].boss).toEqual({ name: 'Reshala', normalizedName: undefined });
    expect(found).toMatchObject({ tasks: 1, traders: 1, maps: 1, items: 1, questItems: 1, mobs: 1, stations: 0 });
  });

  it('leaves out tasks marked for the other game mode only', () => {
    const withModes = {
      ...docs,
      tasks: {
        data: {
          tasks: [
            { id: 'a', name: 'A', trader: 'prapor', gameMode: 'regular' },
            { id: 'b', name: 'B', trader: 'prapor', gameMode: 'pve' },
            { id: 'c', name: 'C', trader: 'prapor', gameMode: 'both' },
            { id: 'd', name: 'D', trader: 'prapor' },
          ],
        },
      },
    };
    const ids = (mode?: 'pvp' | 'pve') => adaptJsonApi(withModes, mode).raw.tasks.map((t) => (t as { id: string }).id);
    expect(ids('pvp')).toEqual(['a', 'c', 'd']);
    expect(ids('pve')).toEqual(['b', 'c', 'd']);
    expect(ids()).toEqual(['a', 'b', 'c', 'd']);
    expect(adaptJsonApi(withModes, 'pvp').taskModes).toEqual({ regular: 1, pve: 1, both: 1, unset: 1 });
  });

  it('counts references it could not resolve', () => {
    expect(adaptJsonApi(docs).unresolved).toEqual({ items: 1, traders: 1 });
  });
});

describe('adaptJsonApi with the live field shapes', () => {
  it('reads string statuses, attribute objects, skill ids, mob references and flat coordinates', () => {
    const { raw } = adaptJsonApi({
      traders: { data: { prapor: { name: 'Prapor', levels: [{ level: 1 }] } } },
      maps: {
        data: {
          maps: { customs: { name: 'Customs', normalizedName: 'customs', bosses: [{ mob: 'bossBully', spawnChance: 0.3, spawnLocations: [{ name: 'Dorms', chance: 1, spawnKey: 'x' }] }], btrStops: [{ name: 'Stop', x: 1, y: 2, z: 3 }] } },
          mobs: { bossBully: { name: 'Reshala', normalizedName: 'reshala' } },
        },
      },
      hideout: {
        data: {
          gen: {
            name: 'Generator',
            levels: [{ level: 1, itemRequirements: [{ item: 'plug', count: 2, attributes: { foundInRaid: true } }], skillRequirements: [{ skill: 'Endurance', level: 2 }] }],
          },
        },
      },
      tasks: {
        data: {
          tasks: {
            t2: {
              name: 'Two',
              trader: 'prapor',
              taskRequirements: [{ task: 't1', status: 'complete' }],
              otherRequirements: [
                { id: 'r1', type: 'globalVariable', variableId: 'v1', compareMethod: '>=', value: 2 },
                { id: 'r2', type: 'dialogue', traders: ['prapor'] },
              ],
              finishRewards: { skillLevelReward: [{ skill: { id: 'Metabolism' }, level: 1 }] },
            },
          },
        },
      },
    });
    const data = normalizeGameData(raw, { mode: 'pvp', source: 'tarkov.dev', lang: 'en', fetchedAt: '', parts: {} });
    expect(data.tasks[0].requires).toEqual([{ taskId: 't1', status: ['complete'] }]);
    expect(data.tasks[0].rewards.skills).toEqual([{ name: 'Metabolism', level: 1 }]);
    expect(data.tasks[0].progress).toEqual([
      { type: 'globalVariable', variableId: 'v1', compare: '>=', value: 2, traderIds: [] },
      { type: 'dialogue', traderIds: ['prapor'] },
    ]);
    expect(data.hideout[0].levels[0].items).toEqual([{ item: expect.objectContaining({ id: 'plug' }), count: 2, foundInRaid: true }]);
    expect(data.hideout[0].levels[0].skills).toEqual([{ name: 'Endurance', level: 2 }]);
    expect(data.maps[0].bosses).toEqual([{ name: 'Reshala', slug: 'reshala', chance: 0.3, locations: [{ name: 'Dorms', chance: 1 }] }]);
    expect(data.maps[0].btrStops).toEqual([{ name: 'Stop', position: { x: 1, y: 2, z: 3 } }]);
  });
});

describe('describeLayout', () => {
  it('lists field names per section, with how many records set each', () => {
    const doc = {
      data: {
        tasks: [
          { id: 'a', name: 'A', objectives: [{ id: 'o', items: [{ id: 'i' }] }], rewards: { xp: 1 } },
          { id: 'b', objectives: [{ zones: [{ map: 'm', outline: [{ x: 1 }] }] }] },
        ],
        questItems: {},
        count: 3,
      },
      translations: [],
    };
    expect(describeLayout(doc)).toBe(
      'top: data, translations; data.tasks: 2 listed (id name:1 objectives[id:1 items:1[id] zones:1[map outline[x]]] rewards:1{xp}); data.questItems: object (); data.count: number',
    );
  });

  it('reads a data section of named records as one keyed collection', () => {
    const data = { a: { name: 'A', levels: [] }, b: { name: 'B', image: 'x' } };
    expect(describeLayout({ data })).toBe('top: data; data: 2 keyed (name levels:0 image:1)');
    expect(describeLayout([1, 2])).toBe('2 listed');
  });
});
