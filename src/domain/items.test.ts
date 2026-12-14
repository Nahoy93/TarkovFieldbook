import { describe, expect, it } from 'vitest';
import { combineNeeds, hideoutNeeds, isTextItem, needTotals, questNeeds } from './items.ts';
import { computeTaskStates } from './quests.ts';
import { item, makeLevel, makeStation, makeTask } from './testing.ts';

const salewa = item('salewa', 'Salewa first aid kit');
const hose = item('hose', 'Corrugated hose');
const roubles = item('roubles', 'Roubles');

const stations = [
  makeStation('medstation', [
    makeLevel(1, { items: [{ item: salewa, count: 1, foundInRaid: true }, { item: roubles, count: 30000 }] }),
    makeLevel(2, { items: [{ item: salewa, count: 2, foundInRaid: true }, { item: hose, count: 1 }] }),
  ]),
  makeStation('lavatory', [makeLevel(1, { items: [{ item: hose, count: 3 }] })]),
];

describe('hideoutNeeds', () => {
  it('adds up the next level of every station', () => {
    const needs = hideoutNeeds(stations, {}, 'next');
    expect(needs.map((n) => [n.key, n.count])).toEqual([
      ['hose', 3],
      ['salewa:fir', 1],
      ['roubles', 30000],
    ]);
  });

  it('adds up everything that is left, with where each item goes', () => {
    const needs = hideoutNeeds(stations, { lavatory: 1 }, 'all');
    expect(needs.find((n) => n.key === 'salewa:fir')).toMatchObject({
      count: 3,
      sources: [
        { kind: 'hideout', stationId: 'medstation', level: 1, count: 1 },
        { kind: 'hideout', stationId: 'medstation', level: 2, count: 2 },
      ],
    });
    expect(needs.find((n) => n.key === 'hose')?.count).toBe(1);
  });
});

describe('questNeeds', () => {
  const tasks = [
    makeTask('shortage', {
      objectives: [
        { id: 'f', type: 'findItem', description: '', optional: false, mapIds: [], items: [salewa], count: 3, foundInRaid: true },
        { id: 'g', type: 'giveItem', description: '', optional: false, mapIds: [], items: [salewa], count: 3, foundInRaid: true },
      ],
    }),
    makeTask('bp-depot', {
      minLevel: 10,
      objectives: [
        { id: 'm1', type: 'mark', description: '', optional: false, mapIds: [], markerItem: item('ms2000') },
        { id: 'm2', type: 'mark', description: '', optional: false, mapIds: [], markerItem: item('ms2000') },
      ],
    }),
    makeTask('tags', {
      objectives: [
        {
          id: 't', type: 'giveItem', description: '', optional: false, mapIds: [],
          items: [item('tag-usec', 'Dogtag USEC'), item('tag-bear', 'Dogtag BEAR')], count: 5,
        },
      ],
    }),
    makeTask('finished', {
      objectives: [{ id: 'x', type: 'giveItem', description: '', optional: false, mapIds: [], items: [hose], count: 9 }],
    }),
  ];
  const states = computeTaskStates(tasks, { faction: 'usec', level: 1, tasks: { finished: 'done' } });

  it('counts hand-overs once (not the matching find objective), and skips done quests', () => {
    const needs = questNeeds(tasks, states, 'available');
    expect(needs.map((n) => [n.key, n.count])).toEqual([
      ['any:tag-bear,tag-usec', 5],
      ['salewa:fir', 3],
    ]);
    expect(needs[0].alternatives).toEqual([item('tag-bear', 'Dogtag BEAR')]);
  });

  it('includes locked quests when asked for everything remaining', () => {
    expect(questNeeds(tasks, states, 'remaining').find((n) => n.key === 'ms2000')?.count).toBe(2);
  });

  it('leaves out a quest that a choice ruled out', () => {
    const give = (id: string) => ({ id, type: 'giveItem' as const, description: '', optional: false, mapIds: [], items: [hose], count: 2 });
    const choice = [
      makeTask('big-customer', { exclusive: ['out-of-curiosity'], objectives: [give('b')] }),
      makeTask('out-of-curiosity', { exclusive: ['big-customer'], objectives: [give('o')] }),
    ];
    const open = computeTaskStates(choice, { faction: 'usec', level: 1, tasks: {} });
    expect(questNeeds(choice, open, 'remaining').find((n) => n.key === 'hose')?.count).toBe(4);
    const chosen = computeTaskStates(choice, { faction: 'usec', level: 1, tasks: { 'big-customer': 'done' } });
    expect(questNeeds(choice, chosen, 'remaining').find((n) => n.key === 'hose')).toBeUndefined();
  });

  it('counts a hand-over that names no item as an item of its own', () => {
    const food = makeTask('acquaintance', {
      objectives: [
        { id: 'acquaintance-1', type: 'giveItem', description: 'Hand over any 10 items from the Food category', optional: false, mapIds: [], itemText: 'Hand over any 10 items from the Food category', count: 10 },
        // Without a count there is nothing to count.
        { id: 'acquaintance-2', type: 'giveItem', description: 'Hand over the gear', optional: false, mapIds: [] },
      ],
    });
    const open = computeTaskStates([food], { faction: 'usec', level: 1, tasks: {} });
    const needs = questNeeds([food], open, 'available');
    expect(needs).toEqual([
      {
        key: 'text:acquaintance-1',
        item: { id: 'text:acquaintance-1', name: 'Hand over any 10 items from the Food category' },
        alternatives: [],
        foundInRaid: false,
        count: 10,
        sources: [{ kind: 'task', taskId: 'acquaintance', count: 10 }],
      },
    ]);
    expect(isTextItem(needs[0].item)).toBe(true);
    expect(isTextItem(salewa)).toBe(false);
  });

  it('combines with hideout needs and totals what is still missing', () => {
    const all = combineNeeds(hideoutNeeds(stations, {}, 'next'), questNeeds(tasks, states, 'available'));
    const salewaNeed = all.find((n) => n.key === 'salewa:fir');
    expect(salewaNeed?.count).toBe(4);
    expect(salewaNeed?.sources.map((s) => s.kind)).toEqual(['hideout', 'task']);
    expect(needTotals(all, { 'salewa:fir': 3, hose: 5 })).toEqual({ missing: 6, total: 12, kinds: 3 });
  });
});
