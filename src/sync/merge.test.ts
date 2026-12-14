import { describe, expect, it } from 'vitest';
import { emptyProfile, type Profile } from '../state/profile.ts';
import { forFriends, mergePayload, mergeProfile, newerRoom, readDevicePayload, readFriendPayload, readOwnRoom, type DevicePayload, type OwnRoom } from './merge.ts';

const KEY = 'k'.repeat(43);
const id = (c: string) => c.repeat(22);

describe('merging two copies of the progress', () => {
  it('lets progress win, and this device where the two differ otherwise', () => {
    const mine: Profile = {
      ...emptyProfile(),
      level: 20,
      tasks: { debut: 'done', shootout: 'failed' },
      started: { checking: true },
      hideout: { generator: 1, workbench: 2 },
      items: { bolts: 2 },
      timers: { 'build:generator': { level: 2, doneAt: '2026-12-14T12:00:00.000Z' } },
    };
    const theirs: Profile = {
      ...emptyProfile(),
      faction: 'usec',
      level: 22,
      tasks: { shootout: 'done', checking: 'done' },
      objectives: { 'delivery-1': true },
      hideout: { generator: 2 },
      items: { bolts: 5, hose: 1 },
    };
    expect(mergeProfile(mine, theirs)).toEqual({
      ...emptyProfile(),
      faction: 'usec',
      level: 22,
      // Different marks: this device's; a quest done on the other is no longer started.
      tasks: { debut: 'done', shootout: 'failed', checking: 'done' },
      started: {},
      objectives: { 'delivery-1': true },
      hideout: { generator: 2, workbench: 2 },
      items: { bolts: 2, hose: 1 },
      timers: { 'build:generator': { level: 2, doneAt: '2026-12-14T12:00:00.000Z' } },
    });
  });

  it('keeps shares and friends from both, but not one removed after it was added', () => {
    const T1 = '2026-12-14T10:00:00.000Z';
    const T2 = '2026-12-14T11:00:00.000Z';
    const T3 = '2026-12-14T12:00:00.000Z';
    const payload = (shares: string[], friends: [string, string][], removed: [string, string][], name = ''): DevicePayload => ({
      v: 1,
      name,
      updatedAt: T1,
      profiles: { pvp: emptyProfile(), pve: emptyProfile(), seasonal: emptyProfile() },
      shares: shares.map((s) => ({ id: id(s), token: id('t'), key: KEY, label: s, created: T1 })),
      friends: friends.map(([f, added]) => ({ id: id(f), key: KEY, name: f, added, color: 0 })),
      removed: Object.fromEntries(removed.map(([x, at]) => [id(x), at])),
    });
    // y was removed on the other device; z removed there too, but added again here after that.
    const merged = mergePayload(
      payload(['a', 'b'], [['x', T1], ['z', T3]], [['y', T1]], 'Johan'),
      payload(['b', 'c'], [['x', T1], ['y', T1]], [['a', T2], ['y', T2], ['z', T2]]),
    );
    expect(merged.shares.map((s) => s.label)).toEqual(['b', 'c']);
    expect(merged.friends.map((f) => f.name)).toEqual(['x', 'z']);
    expect(merged.removed).toEqual({ [id('a')]: T2, [id('y')]: T2, [id('z')]: T2 });
    expect(merged.name).toBe('Johan');
  });

  it('reads only valid payloads, and a friend sees only the quests, levels and hideout', () => {
    expect(readDevicePayload({ v: 2, profiles: {} })).toBeNull();
    expect(readDevicePayload('x')).toBeNull();
    const device = readDevicePayload({
      v: 1,
      name: '  Johan  ',
      profiles: { pvp: { level: 30, items: { bolts: 3 } } },
      shares: [{ id: id('a'), token: id('t'), key: KEY, label: 'Erik' }, { id: 'bad' }],
      friends: [{ id: id('f'), key: KEY, name: 'Anna', color: 3, hidden: true }],
      removed: { [id('z')]: '2026-12-14T10:00:00.000Z', [id('w')]: 'yesterday', bad: '2026-12-14T10:00:00.000Z' },
    });
    expect(device?.name).toBe('Johan');
    expect(device?.profiles.pvp.level).toBe(30);
    expect(device?.profiles.pve).toEqual(emptyProfile());
    expect(device?.shares.map((s) => s.label)).toEqual(['Erik']);
    expect(device?.friends).toEqual([{ id: id('f'), key: KEY, name: 'Anna', added: '', color: 3, hidden: true }]);
    expect(device?.removed).toEqual({ [id('z')]: '2026-12-14T10:00:00.000Z' });

    const friend = readFriendPayload({ v: 1, name: 'Erik', profiles: { pvp: { level: 12, items: { bolts: 3 }, tasks: { debut: 'done' } } } });
    expect(friend?.profiles.pvp).toEqual(forFriends({ ...emptyProfile(), level: 12, tasks: { debut: 'done' } }));
    expect(Object.keys(friend!.profiles.pvp)).not.toContain('items');
    expect(friend).not.toHaveProperty('pos');
  });

  it('keeps one chat room on all devices: the newer, but never one that was replaced', () => {
    const room = (c: string, created: string): OwnRoom => ({ id: id(c), key: KEY, token: id('t'), created });
    const old = room('a', '2026-12-14T10:00:00.000Z');
    const made = room('b', '2026-12-14T11:00:00.000Z');
    const same = room('c', '2026-12-14T11:00:00.000Z');
    expect(newerRoom(old, made, {})).toBe(made);
    expect(newerRoom(made, old, {})).toBe(made);
    expect(newerRoom(undefined, old, {})).toBe(old);
    expect(newerRoom(null, undefined, {})).toBeUndefined();
    // Made at the same moment on two devices: both keep the same one.
    expect(newerRoom(made, same, {})).toBe(made);
    expect(newerRoom(same, made, {})).toBe(made);
    // A room replaced when a share stopped (that friend had its link) does not come back from a device
    // that had not heard; with no other, there is none until a new one is made.
    expect(newerRoom(made, old, { [made.id]: '2026-12-14T12:00:00.000Z' })).toBe(old);
    expect(newerRoom(made, undefined, { [made.id]: '2026-12-14T12:00:00.000Z' })).toBeUndefined();

    const payload = (r?: OwnRoom, removed: Record<string, string> = {}): DevicePayload => ({
      v: 1,
      name: '',
      updatedAt: old.created,
      profiles: { pvp: emptyProfile(), pve: emptyProfile(), seasonal: emptyProfile() },
      shares: [],
      friends: [],
      removed,
      ...(r && { room: r }),
    });
    expect(mergePayload(payload(old), payload(made)).room).toBe(made);
    expect(mergePayload(payload(made), payload(undefined, { [made.id]: same.created })).room).toBeUndefined();
    expect(readDevicePayload(JSON.parse(JSON.stringify(payload(made))))?.room).toEqual(made);
    expect(readDevicePayload({ ...payload(), room: { ...made, token: 'short' } })).not.toHaveProperty('room');
    expect(readOwnRoom({ ...made, created: 'yesterday' })).toBeNull();
    // A friend gets the room's link, never the token their devices would post with.
    expect(readFriendPayload({ v: 1, name: 'Erik', profiles: {}, room: made })?.room).toEqual({ id: made.id, key: KEY });
    expect(readFriendPayload({ v: 1, name: 'Erik', profiles: {}, room: { id: '../x', key: KEY } })).not.toHaveProperty('room');
  });

  it("reads a friend's position only when every part of it is valid", () => {
    const pos = { mapId: 'ground-zero', mode: 'pve', x: -12.5, z: 300, q: [0, 0.70711, 0, 0.70711], at: '2026-12-14T10:00:00.000Z' };
    const payload = (p: unknown) => readFriendPayload({ v: 1, name: 'Erik', profiles: {}, pos: p });
    expect(payload(pos)?.pos).toEqual(pos);
    expect(payload({ ...pos, extra: '<b>' })?.pos).toEqual(pos);
    for (const bad of [
      { ...pos, mapId: '../customs' },
      { ...pos, mode: 'arena' },
      { ...pos, x: Number.NaN },
      { ...pos, z: 1e9 },
      { ...pos, q: [0, 1, 0] },
      { ...pos, q: [0, 1, 0, '1'] },
      { ...pos, at: 'yesterday' },
      'customs',
    ])
      expect(payload(bad)).not.toHaveProperty('pos');
  });
});
