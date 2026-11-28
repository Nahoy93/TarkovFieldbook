import { describe, expect, it } from 'vitest';
import {
  computeTaskStates,
  isForFaction,
  kappaProgress,
  marksWithPrerequisites,
  sortTasks,
  tradersWithLevels,
  type QuestProgress,
} from './quests.ts';
import { makeTask } from './testing.ts';

const progress = (extra: Partial<QuestProgress> = {}): QuestProgress => ({
  faction: 'usec',
  level: 1,
  tasks: {},
  ...extra,
});
const complete = (taskId: string) => ({ taskId, status: ['complete'] });

describe('computeTaskStates', () => {
  const chain = [
    makeTask('debut'),
    makeTask('checking', { requires: [complete('debut')], minLevel: 2 }),
    makeTask('delivery', { requires: [complete('checking')], minLevel: 5 }),
  ];

  it('unlocks a quest when its prerequisites are done and the level is reached', () => {
    let states = computeTaskStates(chain, progress());
    expect(states.get('debut')).toEqual({ status: 'available', reasons: [] });
    expect(states.get('checking')).toEqual({
      status: 'locked',
      reasons: [{ kind: 'level', level: 2 }, { kind: 'task', taskId: 'debut', status: ['complete'] }],
    });

    states = computeTaskStates(chain, progress({ level: 2, tasks: { debut: 'done' } }));
    expect(states.get('debut')?.status).toBe('done');
    expect(states.get('checking')?.status).toBe('available');
    expect(states.get('delivery')?.status).toBe('locked');
  });

  it('keeps done and failed marks even when requirements are not met', () => {
    const states = computeTaskStates(chain, progress({ tasks: { delivery: 'done', checking: 'failed' } }));
    expect(states.get('delivery')?.status).toBe('done');
    expect(states.get('checking')?.status).toBe('failed');
  });

  it('handles requirements on failed and started quests', () => {
    const tasks = [
      makeTask('choice'),
      makeTask('after-fail', { requires: [{ taskId: 'choice', status: ['failed'] }] }),
      makeTask('either', { requires: [{ taskId: 'choice', status: ['complete', 'failed'] }] }),
      makeTask('while-active', { requires: [{ taskId: 'choice', status: ['active'] }] }),
    ];
    let states = computeTaskStates(tasks, progress());
    expect(states.get('after-fail')?.status).toBe('locked');
    expect(states.get('either')?.status).toBe('locked');
    expect(states.get('while-active')?.status).toBe('available');

    states = computeTaskStates(tasks, progress({ tasks: { choice: 'failed' } }));
    expect(states.get('after-fail')?.status).toBe('available');
    expect(states.get('either')?.status).toBe('available');
    expect(states.get('while-active')?.status).toBe('locked');

    states = computeTaskStates(tasks, progress({ tasks: { choice: 'done' } }));
    expect(states.get('after-fail')?.status).toBe('locked');
    expect(states.get('while-active')?.status).toBe('available');
  });

  it('treats a started requirement on a locked quest as unmet', () => {
    const tasks = [
      makeTask('first', { minLevel: 10 }),
      makeTask('second', { requires: [{ taskId: 'first', status: ['active'] }] }),
    ];
    expect(computeTaskStates(tasks, progress()).get('second')?.status).toBe('locked');
    expect(computeTaskStates(tasks, progress({ level: 10 })).get('second')?.status).toBe('available');
  });

  it('ignores unknown prerequisites and survives requirement cycles', () => {
    const tasks = [
      makeTask('orphan', { requires: [complete('removed-from-game')] }),
      makeTask('a', { requires: [{ taskId: 'b', status: ['active'] }] }),
      makeTask('b', { requires: [{ taskId: 'a', status: ['active'] }] }),
    ];
    const states = computeTaskStates(tasks, progress());
    expect(states.get('orphan')?.status).toBe('available');
    expect(states.get('a')?.status).toBe('locked');
    expect(states.get('b')?.status).toBe('locked');
  });
});

describe('trader levels and progress since patch 1.1', () => {
  const ll = (traderId: string, value: number) => ({ traderId, type: 'level', compare: '>=', value });
  const counter = { type: 'globalVariable', variableId: 'v', compare: '>=', value: 2, traderIds: [] };

  it('locks a quest until the loyalty level is set high enough', () => {
    const tasks = [makeTask('tier2', { traderRequirements: [ll('prapor', 2)] })];
    expect(computeTaskStates(tasks, progress()).get('tier2')).toEqual({
      status: 'locked',
      reasons: [{ kind: 'trader', traderId: 'prapor', level: 2 }],
    });
    expect(computeTaskStates(tasks, progress({ traders: { prapor: 2 } })).get('tier2')?.status).toBe('available');
  });

  it('does not lock on trader requirements it cannot track', () => {
    const tasks = [makeTask('rep', { traderRequirements: [{ traderId: 'prapor', type: 'reputation', compare: '>=', value: 0.5 }] })];
    expect(computeTaskStates(tasks, progress()).get('rep')?.status).toBe('available');
  });

  it('marks a quest that waits for unknown progress as maybe, once everything else is met', () => {
    const tasks = [
      makeTask('first'),
      makeTask('group2', { requires: [complete('first')], progress: [counter] }),
      makeTask('after', { requires: [{ taskId: 'group2', status: ['active'] }] }),
    ];
    expect(computeTaskStates(tasks, progress()).get('group2')?.status).toBe('locked');
    const states = computeTaskStates(tasks, progress({ tasks: { first: 'done' } }));
    expect(states.get('group2')).toEqual({ status: 'maybe', reasons: [{ kind: 'progress', type: 'globalVariable' }] });
    // A maybe quest is not known to be started, so it does not unlock what needs it started.
    expect(states.get('after')?.status).toBe('locked');
  });

  it('lists traders that some quest needs a higher level with', () => {
    const traders = [
      { id: 'prapor', name: 'Prapor', levels: [1, 2, 3, 4].map((level) => ({ level })) },
      { id: 'fence', name: 'Fence', levels: [] },
    ];
    const tasks = [makeTask('a', { traderRequirements: [ll('prapor', 3), ll('fence', 1)] })];
    expect(tradersWithLevels(traders, tasks)).toEqual([{ trader: traders[0], max: 4 }]);
  });
});

describe('isForFaction', () => {
  it('hides quests of the other faction only when a faction is chosen', () => {
    const usec = makeTask('textile-usec', { faction: 'usec' });
    expect(isForFaction(usec, 'usec')).toBe(true);
    expect(isForFaction(usec, 'bear')).toBe(false);
    expect(isForFaction(usec, null)).toBe(true);
    expect(isForFaction(makeTask('shared'), 'bear')).toBe(true);
  });
});

describe('marksWithPrerequisites', () => {
  it('marks the whole chain before a quest, keeping existing marks', () => {
    const tasks = [
      makeTask('a'),
      makeTask('b', { requires: [complete('a')] }),
      makeTask('alt', {}),
      makeTask('c', { requires: [complete('b'), { taskId: 'alt', status: ['failed'] }] }),
      makeTask('d', { requires: [{ taskId: 'c', status: ['active'] }] }),
    ];
    expect(marksWithPrerequisites('d', tasks, { a: 'done' })).toEqual({ d: 'done', b: 'done', alt: 'failed' });
  });
});

describe('sortTasks and kappaProgress', () => {
  it('sorts by trader order, level and name', () => {
    const traders = [{ id: 'prapor', name: 'Prapor', levels: [] }, { id: 'therapist', name: 'Therapist', levels: [] }];
    const tasks = [
      makeTask('z', { traderId: 'therapist' }),
      makeTask('b', { minLevel: 5 }),
      makeTask('a', { minLevel: 5 }),
      makeTask('c', { minLevel: 1 }),
    ];
    expect(sortTasks(tasks, traders).map((t) => t.id)).toEqual(['c', 'a', 'b', 'z']);
  });

  it('counts kappa quests for the chosen faction', () => {
    const tasks = [
      makeTask('a', { kappa: true }),
      makeTask('b', { kappa: true, faction: 'bear' }),
      makeTask('c', { kappa: true }),
      makeTask('d'),
    ];
    expect(kappaProgress(tasks, progress({ tasks: { a: 'done', d: 'done' } }))).toEqual({ done: 1, total: 2 });
  });
});
