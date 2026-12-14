import { describe, expect, it } from 'vitest';
import type { MapData } from '../data/types.ts';
import { makeTask } from '../domain/testing.ts';
import type { MapInfo } from '../app/model.ts';
import { questsOnMap } from '../map/quests.ts';
import { emptyProfile, type Profile } from '../state/profile.ts';
import { friendQuests, friendsOnMap, sharedByMap } from './friends.ts';
import { forFriends, type FriendPayload } from './merge.ts';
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
