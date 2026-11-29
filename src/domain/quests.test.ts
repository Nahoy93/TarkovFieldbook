import { describe, expect, it } from 'vitest';
import {
  completedByTier,
  computeTaskStates,
  isChosenAway,
  isForFaction,
  kappaProgress,
  marksWithPrerequisites,
  sortQuests,
  sortTasks,
  tierKey,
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

  it('locks the other quests of a choice once one of them is done', () => {
    // Spare Sanitar or kill him: the second quest needs the first accepted.
    const tasks = [
      makeTask('sadist', { exclusive: ['difficult-choice'] }),
      makeTask('difficult-choice', { requires: [{ taskId: 'sadist', status: ['active'] }], exclusive: ['sadist'] }),
    ];
    let states = computeTaskStates(tasks, progress());
    expect(states.get('sadist')?.status).toBe('available');
    expect(states.get('difficult-choice')?.status).toBe('available');
    expect(isChosenAway(states.get('sadist'))).toBe(false);

    states = computeTaskStates(tasks, progress({ tasks: { sadist: 'done' } }));
    expect(states.get('difficult-choice')).toEqual({ status: 'locked', reasons: [{ kind: 'chosen', taskIds: ['sadist'] }] });
    expect(isChosenAway(states.get('difficult-choice'))).toBe(true);

    states = computeTaskStates(tasks, progress({ tasks: { 'difficult-choice': 'done' } }));
    expect(states.get('sadist')?.status).toBe('locked');
    expect(states.get('difficult-choice')?.status).toBe('done');
    // A failed quest of the choice rules nothing out.
    expect(computeTaskStates(tasks, progress({ tasks: { sadist: 'failed' } })).get('difficult-choice')?.status).toBe('locked');
    expect(isChosenAway(computeTaskStates(tasks, progress({ tasks: { sadist: 'failed' } })).get('difficult-choice'))).toBe(false);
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

  it('unlocks a quest behind a counter the wiki explains once enough quests of the tier are done', () => {
    const tier = { traderId: 'prapor', level: 2 };
    const tasks = [
      makeTask('a', { tier: 2 }),
      makeTask('b', { tier: 2 }),
      makeTask('other-tier', { tier: 1 }),
      makeTask('other-trader', { tier: 2, traderId: 'skier' }),
      makeTask('gated', { tier: 2, progress: [{ ...counter, tier }] }),
    ];
    const marks = { a: 'done', 'other-tier': 'done', 'other-trader': 'done' } as const;
    expect(completedByTier(tasks, marks)).toEqual(new Map([[tierKey('prapor', 2), 1], [tierKey('prapor', 1), 1], [tierKey('skier', 2), 1]]));
    expect(computeTaskStates(tasks, progress({ tasks: marks })).get('gated')).toEqual({
      status: 'locked',
      reasons: [{ kind: 'tier', traderId: 'prapor', level: 2, needed: 2, done: 1 }],
    });
    expect(computeTaskStates(tasks, progress({ tasks: { ...marks, b: 'done' } })).get('gated')).toEqual({ status: 'available', reasons: [] });
  });

  it('still says maybe for a dialogue or a counter without the wiki, also next to a counter it can check', () => {
    const dialogue = { type: 'dialogue', traderIds: ['prapor'] };
    const explained = { ...counter, value: 0, tier: { traderId: 'prapor', level: 1 } };
    const tasks = [makeTask('talk', { progress: [explained, dialogue] }), makeTask('unknown', { progress: [counter] })];
    const states = computeTaskStates(tasks, progress());
    expect(states.get('talk')).toEqual({ status: 'maybe', reasons: [{ kind: 'progress', type: 'dialogue' }] });
    expect(states.get('unknown')).toEqual({ status: 'maybe', reasons: [{ kind: 'progress', type: 'globalVariable' }] });
  });

  it('checks previous quests that only the wiki names where it can', () => {
    const story = 'Tell Mechanic about the icebreaker in the Boreas story chapter.';
    const tasks = [
      makeTask('a'),
      makeTask('b'),
      makeTask('either', { notes: [{ kind: 'previousAny', text: 'A, B', quests: ['A', 'B'], taskIds: ['a', 'b'] }] }),
      makeTask('either-unknown', { notes: [{ kind: 'previousAny', text: 'A, Gone', quests: ['A', 'Gone'], taskIds: ['a'] }] }),
      makeTask('after-unknown', { notes: [{ kind: 'previous', text: 'Gone' }] }),
      makeTask('edition', { notes: [{ kind: 'edition', text: 'Edge of Darkness' }] }),
      makeTask('story', { notes: [{ kind: 'text', text: story }] }),
      makeTask('story-locked', { minLevel: 20, notes: [{ kind: 'text', text: story }] }),
    ];
    let states = computeTaskStates(tasks, progress());
    expect(states.get('either')).toEqual({ status: 'locked', reasons: [{ kind: 'anyTask', taskIds: ['a', 'b'] }] });
    expect(states.get('either-unknown')).toEqual({ status: 'maybe', reasons: [{ kind: 'note', text: 'A, Gone' }] });
    expect(states.get('after-unknown')).toEqual({ status: 'maybe', reasons: [{ kind: 'note', text: 'Gone' }] });
    // Players know their edition; a condition the wiki words as text cannot be checked.
    expect(states.get('edition')?.status).toBe('available');
    expect(states.get('story')).toEqual({ status: 'maybe', reasons: [{ kind: 'note', text: story }] });
    expect(states.get('story-locked')).toEqual({ status: 'locked', reasons: [{ kind: 'level', level: 20 }] });

    states = computeTaskStates(tasks, progress({ tasks: { b: 'done' } }));
    expect(states.get('either')?.status).toBe('available');
    expect(computeTaskStates(tasks, progress({ tasks: { a: 'done' } })).get('either-unknown')?.status).toBe('available');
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

describe('sortQuests', () => {
  const xp = (value: number) => ({ xp: value, standing: [], items: [], offers: [], skills: [], traders: [] });
  const tasks = [
    makeTask('a', { name: 'Gunsmith - Part 10', minLevel: 30, mapId: 'woods', rewards: xp(100) }),
    makeTask('b', { name: 'Gunsmith - Part 2', minLevel: 5, mapId: null, rewards: xp(900) }),
    makeTask('c', { name: 'debut', minLevel: 5, mapId: 'customs', rewards: xp(500) }),
  ];
  const mapName = (id: string | null) => (id ? id[0].toUpperCase() + id.slice(1) : undefined);
  const ids = (by: Parameters<typeof sortQuests>[1]) => sortQuests(tasks, by, mapName).map((t) => t.id);

  it('keep the default order for trader', () => {
    expect(ids('trader')).toEqual(['a', 'b', 'c']);
  });
  it('sort names alphabetically, ignoring case and with numbers in order', () => {
    expect(ids('name')).toEqual(['c', 'b', 'a']);
    expect(ids('nameDesc')).toEqual(['a', 'b', 'c']);
  });
  it('sort by level, then name', () => {
    expect(ids('level')).toEqual(['c', 'b', 'a']);
    expect(ids('levelDesc')).toEqual(['a', 'c', 'b']);
  });
  it('sort by map name with quests for any map last', () => {
    expect(ids('map')).toEqual(['c', 'a', 'b']);
  });
  it('sort by most XP first', () => {
    expect(ids('xp')).toEqual(['b', 'c', 'a']);
  });
});
