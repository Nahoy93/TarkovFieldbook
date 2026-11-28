import { describe, expect, it } from 'vitest';
import { adaptJsonApi, collection, datasetUrl, describeLayout } from './json-api.ts';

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

  it('counts references it could not resolve', () => {
    expect(adaptJsonApi(docs).unresolved).toEqual({ items: 1, traders: 1 });
  });
});

describe('describeLayout', () => {
  it('lists field names per section, two levels deep', () => {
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
      'top: data, translations; data.tasks: 2 listed (id name objectives[id items[id] zones[map outline]] rewards{xp}); data.questItems: object (); data.count: number',
    );
  });

  it('reads a data section of named records as one keyed collection', () => {
    const data = { a: { name: 'A', levels: [] }, b: { name: 'B', image: 'x' } };
    expect(describeLayout({ data })).toBe('top: data; data: 2 keyed (name levels image)');
    expect(describeLayout([1, 2])).toBe('2 listed');
  });
});
