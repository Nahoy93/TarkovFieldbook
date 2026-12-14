import { describe, expect, it } from 'vitest';
import type { MapData } from '../data/types.ts';
import { makeTask } from '../domain/testing.ts';
import type { MapInfo } from '../app/model.ts';
import { questsOnMap } from '../map/quests.ts';
import { emptyProfile, type Profile } from '../state/profile.ts';
import { anyFriendPlaced, friendQuests, friendsHere, friendsOnMap, sharedByMap } from './friends.ts';
import { forFriends, type FriendPayload, type SharedPosition } from './merge.ts';
import type { Friend } from './state.ts';

const KEY = 'k'.repeat(43);
const tasks = [
  makeTask('debut', { mapId: 'customs' }),
  makeTask('checking', { mapId: 'customs', minLevel: 2, requires: [{ taskId: 'debut', status: ['complete'] }] }),
  makeTask('delivery', { mapId: 'customs', minLevel: 5, requires: [{ taskId: 'checking', status: ['complete'] }] }),
  makeTask('usec-only', { mapId: 'woods', faction: 'usec' }),
  makeTask('shortage', { mapId: 'woods' }),
];
const byId = new Map(tasks.map((t) => [t.id, t]));

const friend = (name: string, pvp: Partial<Profile>, extra: Partial<Friend> = {}, color = 0): Friend => {
  const view = forFriends({ ...emptyProfile(), ...pvp });
  const empty = forFriends(emptyProfile());
  const data: FriendPayload = { v: 1, name, updatedAt: '', profiles: { pvp: view, pve: empty, seasonal: empty } };
  return { id: name.padEnd(22, 'x'), key: KEY, name, added: '', color, data, ...extra };
};

describe("friends' quests", () => {
  it('works out what each friend has active, and leaves out hidden friends, stopped shares and an empty mode', () => {
    const list = friendQuests(
      [
        friend('Erik', { level: 6, faction: 'bear', tasks: { debut: 'done', checking: 'done' } }),
        friend('Anna', { level: 2, faction: 'usec', tasks: { debut: 'done' }, started: { shortage: true } }),
        friend('Hidden', { level: 9, tasks: { debut: 'done' } }, { hidden: true }),
        friend('Gone', { level: 9, tasks: { debut: 'done' } }, { gone: true }),
        friend('New', {}),
      ],
      'pvp',
      tasks,
    );
    expect(list.map((f) => f.name)).toEqual(['Erik', 'Anna']);
    expect([...list[0].active].sort()).toEqual(['delivery', 'shortage']);
    // Anna is USEC, so the USEC quest is hers; Shortage is started.
    expect([...list[1].active].sort()).toEqual(['checking', 'shortage', 'usec-only']);
    // PvE has no progress of theirs.
    expect(friendQuests([friend('Erik', { level: 6, tasks: { debut: 'done' } })], 'pve', tasks)).toEqual([]);
  });

  it("marks the player's quests friends share, and lists theirs on the map that the player has not", () => {
    const [erik, anna] = friendQuests(
      [friend('Erik', { level: 6, tasks: { debut: 'done', checking: 'done' } }), friend('Anna', { level: 2, tasks: { debut: 'done' } }, {}, 1)],
      'pvp',
      tasks,
    );
    const extra = { pins: { delivery: [{ mapId: 'customs', x: 1, y: 2, title: 'Car', reason: 'marked' }] }, pictures: {} } as unknown as MapData;
    const mine = questsOnMap([byId.get('checking')!], 'customs', extra);
    const around = friendsOnMap([erik, anna], mine, 'customs', byId, extra);
    expect(around.shared.get('checking')?.map((f) => f.name)).toEqual(['Anna']);
    expect(around.theirs.map((q) => [q.task.id, q.friends.map((f) => f.name), q.pins.length])).toEqual([['delivery', ['Erik'], 1]]);

    const maps = [
      { map: { id: 'customs' }, quests: mine },
      { map: { id: 'woods' }, quests: questsOnMap([byId.get('shortage')!], 'woods') },
    ] as unknown as MapInfo[];
    // As many shared quests on both: the map more friends share comes first.
    expect(sharedByMap(maps, [erik, anna]).map((r) => [r.info.map.id, r.count, r.friends.map((f) => f.name)])).toEqual([
      ['woods', 1, ['Erik', 'Anna']],
      ['customs', 1, ['Anna']],
    ]);
  });
});

describe('where friends are', () => {
  const now = Date.parse('2026-12-14T20:30:00.000Z');
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  // Pixels are metres on this map.
  const plan = { width: 4000, height: 2000, position: { flip: false, a: 1, b: 0, tx: 0, ty: 0, error: 0 } };
  const at = (name: string, pos: Partial<SharedPosition>, extra: Partial<Friend> = {}, color = 0): Friend => {
    const f = friend(name, {}, extra, color);
    return { ...f, data: { ...f.data!, pos: { mapId: 'customs', mode: 'pvp', x: 100, z: 200, q: [0, 0.70711, 0, 0.70711], at: ago(2), ...pos } } };
  };

  it('shows a friend on the map their screenshot is from, in the same mode, for half an hour', () => {
    const friends = [
      at('Erik', { at: ago(29) }, {}, 2),
      at('Anna', { mapId: 'woods' }),
      at('Olle', { mode: 'pve' }),
      at('Lisa', { at: ago(31) }),
      at('Kim', { x: 9000 }),
      at('Hidden', {}, { hidden: true }),
      at('Gone', {}, { gone: true }),
      friend('Nopos', {}),
    ];
    expect(friendsHere(friends, 'pvp', 'customs', plan, now)).toEqual([{ id: friends[0].id, name: 'Erik', color: 2, x: 100, y: 200, heading: expect.closeTo(0, 2), at: ago(29) }]);
    expect(friendsHere(friends, 'pvp', 'customs', undefined, now)).toEqual([]);
    expect(friendsHere(friends, 'pvp', 'woods', plan, now).map((f) => f.name)).toEqual(['Anna']);
    expect(anyFriendPlaced(friends, now)).toBe(true);
    expect(anyFriendPlaced([friends[3], friends[5], friends[7]], now)).toBe(false);
  });
});
