import { describe, expect, it } from 'vitest';
import type { Trader } from '../data/types.ts';
import { computeTaskStates } from './quests.ts';
import { goalChain, goalPlan, mapWorth, questWorth } from './plan.ts';
import { item, makeTask } from './testing.ts';

const complete = (taskId: string) => ({ taskId, status: ['complete'] });
const give = (id: string, itemId: string, count = 1) => ({
  id,
  type: 'giveItem',
  description: `Hand over ${itemId}`,
  optional: false,
  mapIds: [],
  items: [item(itemId)],
  count,
  foundInRaid: true,
});

const tasks = [
  makeTask('introduction', { traderId: 'jaeger' }),
  makeTask('shooter-1', { traderId: 'jaeger', requires: [complete('introduction')], kappa: true }),
  makeTask('shooter-2', { traderId: 'jaeger', requires: [complete('shooter-1')], kappa: true, traderRequirements: [{ traderId: 'jaeger', type: 'level', compare: '>=', value: 2 }] }),
  makeTask('side', { requires: [{ taskId: 'introduction', status: ['active'] }] }),
  makeTask('collector', {
    traderId: 'fence',
    minLevel: 40,
    kappa: true,
    requires: [complete('shooter-2')],
    traderRequirements: [
      { traderId: 'ragman', type: 'level', compare: '>=', value: 4 },
      { traderId: 'prapor', type: 'level', compare: '>=', value: 4 },
      { traderId: 'fence', type: 'reputation', compare: '>=', value: 3 },
    ],
    objectives: [give('collector-1', 'axe'), give('collector-2', 'parrot')],
    notes: [{ kind: 'text', text: 'Talk to Fence first.' }],
  }),
];
const traders: Trader[] = [
  { id: 'prapor', name: 'Prapor', levels: [{ level: 1 }, { level: 4, playerLevel: 36, reputation: 7.9 }] },
  { id: 'ragman', name: 'Ragman', levels: [{ level: 1 }, { level: 4, playerLevel: 42, reputation: 6.5 }] },
  { id: 'jaeger', name: 'Jaeger', levels: [{ level: 1 }, { level: 2, playerLevel: 9, reputation: 0.6 }] },
  { id: 'fence', name: 'Fence', levels: [{ level: 1 }] },
] as Trader[];

describe('goalChain', () => {
  it('takes the goal quests and every quest they need done first, prerequisites first', () => {
    expect(goalChain(tasks, (t) => t.kappa).map((t) => t.id)).toEqual(['introduction', 'shooter-1', 'shooter-2', 'collector']);
  });
});

describe('goalPlan', () => {
  const plan = (marks: Record<string, 'done' | 'failed'>, loyalty: Record<string, number> = {}) =>
    goalPlan(tasks, (t) => t.kappa, marks, computeTaskStates(tasks, { faction: null, level: 1, tasks: marks, traders: loyalty }), { traders: loyalty }, traders);

  it('sums up what the quests left need: level, loyalty, what is not tracked, notes and items', () => {
    const p = plan({ introduction: 'done' });
    expect(p.done).toBe(1);
    expect(p.left.map((t) => t.id)).toEqual(['shooter-1', 'shooter-2', 'collector']);
    // Ragman LL4 asks for level 42, more than the quest's own 40.
    expect(p.level).toEqual({ need: 42, taskId: 'collector', trader: { id: 'ragman', level: 4 } });
    expect(p.traders).toEqual([
      { traderId: 'prapor', need: 4, taskId: 'collector' },
      { traderId: 'ragman', need: 4, taskId: 'collector' },
      { traderId: 'jaeger', need: 2, taskId: 'shooter-2' },
    ]);
    expect(p.unchecked).toEqual([{ traderId: 'fence', type: 'reputation', value: 3, taskId: 'collector' }]);
    expect(p.notes).toEqual([{ text: 'Talk to Fence first.', taskId: 'collector' }]);
    expect(p.items.map((n) => [n.key, n.count])).toEqual([
      ['axe:fir', 1],
      ['parrot:fir', 1],
    ]);
  });

  it('drops a loyalty level the player has from the level it asks for', () => {
    expect(plan({}, { ragman: 4 }).level).toEqual({ need: 40, taskId: 'collector' });
  });

  it('has nothing left when every quest is done', () => {
    const p = plan({ introduction: 'done', 'shooter-1': 'done', 'shooter-2': 'done', collector: 'done' });
    expect(p).toMatchObject({ done: 4, left: [], level: undefined, traders: [], unchecked: [], notes: [], items: [] });
  });
});

describe('map worth', () => {
  it('counts a started quest and a quest Kappa needs more, and the quests a quest opens up to four', () => {
    expect(questWorth({ started: false, kappa: false, opens: 0 })).toBe(1);
    expect(questWorth({ started: true, kappa: false, opens: 0 })).toBe(3);
    expect(questWorth({ started: false, kappa: true, opens: 10 })).toBe(4);
    expect(mapWorth([{ started: true, kappa: false, opens: 1 }, { started: false, kappa: true, opens: 2 }])).toEqual({ score: 6.5, started: 1, kappa: 1, opens: 3 });
  });
});
