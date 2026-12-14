// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { followOtherWindows } from '../app/windows.ts';
import { setupI18n } from '../i18n/index.ts';
import { emptyProfile, MODES, type Profile } from '../state/profile.ts';
import { STORAGE_KEY, useStore } from '../state/store.ts';
import { setSyncServer } from './api.ts';
import { unseal } from './crypto.ts';
import {
  addFriend,
  addShare,
  deleteAll,
  join,
  leave,
  quietly,
  refreshFriends,
  removeShare,
  resetEngine,
  restart,
  setPosition,
  setSharePosition,
  syncNow,
  turnOn,
  watchProgress,
} from './engine.ts';
import { readFriendPayload, type SharedPosition } from './merge.ts';
import { emptySync, useSync, type SyncState } from './state.ts';
import { fakeServer } from './testing.ts';

const SERVER = 'https://sync.example';

/** One device: its progress and its sharing state, swapped in and out of the stores. */
interface Device {
  profiles: Record<(typeof MODES)[number], Profile>;
  sync: SyncState;
}
const fresh = (): Device => ({ profiles: { pvp: emptyProfile(), pve: emptyProfile(), seasonal: emptyProfile() }, sync: emptySync() });
let current: Device | null = null;
function use(device: Device) {
  if (current) current.profiles = useStore.getState().profiles;
  if (current) current.sync = useSync.getState();
  resetEngine();
  act(() => {
    quietly(() => useStore.setState({ profiles: device.profiles }));
    useSync.setState(device.sync, true);
  });
  current = device;
}
const mark = (id: string) => act(() => useStore.getState().markTasks({ [id]: 'done' }));
const settle = async () => {
  await act(() => vi.advanceTimersByTimeAsync(2500));
  await act(() => syncNow());
};

let server: ReturnType<typeof fakeServer>;

beforeAll(() => {
  setupI18n('en');
  setSyncServer(SERVER);
  watchProgress();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  server = fakeServer(SERVER);
  vi.stubGlobal('fetch', server.fetch);
  current = null;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  use(fresh());
});

describe('sync between devices', () => {
  it('sends the progress, and a second device joins and follows it', async () => {
    const pc = fresh();
    const phone = fresh();
    use(pc);
    mark('debut');
    act(() => turnOn());
    await settle();
    const me = useSync.getState().me!;
    expect(useSync.getState()).toMatchObject({ status: 'ok', dirty: false, me: { version: 1 } });
    // The server holds only encrypted text.
    expect(server.records.get(me.id)?.data).not.toContain('debut');

    use(phone);
    mark('shootout');
    expect(await join({ id: me.id, token: me.token, key: me.key }, false)).toBe('ok');
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done' });
    mark('checking');
    await settle();

    use(pc);
    await act(() => syncNow());
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done', checking: 'done' });
    expect(useSync.getState()).toMatchObject({ dirty: false, me: { version: 2 } });
  });

  it('merges what two devices changed before either synced', async () => {
    const pc = fresh();
    const phone = fresh();
    use(pc);
    act(() => turnOn());
    await settle();
    const me = useSync.getState().me!;
    use(phone);
    await join(me, true);

    // Both change without the network.
    use(pc);
    mark('debut');
    use(phone);
    mark('shootout');
    // The phone sends first; the computer finds a newer record and merges.
    await settle();
    use(pc);
    await settle();
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done', shootout: 'done' });
    use(phone);
    await act(() => syncNow());
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done', shootout: 'done' });
  });

  it('leaves a change read from another window of the app (an installed app, a browser tab) to that window to send', async () => {
    use(fresh());
    act(() => turnOn());
    await settle();
    const stop = followOtherWindows();
    try {
      // The other window saved a quest; it sends it itself.
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
      saved.state.profiles.pvp.tasks = { debut: 'done' };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      act(() => void dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, storageArea: localStorage })));
      expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done' });
      expect(useSync.getState().dirty).toBe(false);
      // A change made here is sent from here.
      mark('checking');
      expect(useSync.getState().dirty).toBe(true);
    } finally {
      stop();
    }
  });

  it('stops when the record was deleted from another device', async () => {
    const pc = fresh();
    const phone = fresh();
    use(pc);
    act(() => turnOn());
    await settle();
    const me = useSync.getState().me!;
    use(phone);
    await join(me, false);
    use(pc);
    await act(() => deleteAll());
    expect(useSync.getState()).toMatchObject({ me: null, status: 'off' });
    use(phone);
    await act(() => syncNow());
    expect(useSync.getState().status).toBe('gone');
  });

  it('stops sharing on this device when it leaves, and keeps the shares stopped when it starts again', async () => {
    const pc = fresh();
    use(pc);
    act(() => turnOn());
    const share = addShare('Erik');
    await settle();
    expect(server.records.has(share.id)).toBe(true);
    // Leaving: the other devices go on writing the share, this one no longer does.
    act(() => leave());
    expect(useSync.getState()).toMatchObject({ me: null, shares: [], status: 'off' });

    // A record that went missing starts again from this device, without the shares that were stopped.
    const phone = fresh();
    use(phone);
    act(() => turnOn());
    const second = addShare('Anna');
    await settle();
    const me = useSync.getState().me!;
    server.records.delete(me.id);
    server.records.delete(second.id);
    await act(() => syncNow());
    expect(useSync.getState().status).toBe('gone');
    act(() => restart());
    await settle();
    expect(useSync.getState()).toMatchObject({ status: 'ok', shares: [], me: { version: 1 } });
    expect(useSync.getState().removed[second.id]).toBeTruthy();
    expect(server.records.has(second.id)).toBe(false);
  });

  it('says why a link does not work', async () => {
    use(fresh());
    expect(await join({ id: 'A'.repeat(22), token: 'B'.repeat(22), key: 'C'.repeat(43) }, false)).toBe('missing');
    server.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await join({ id: 'A'.repeat(22), token: 'B'.repeat(22), key: 'C'.repeat(43) }, false)).toBe('offline');
  });
});

describe('sharing with friends', () => {
  it('shows a friend only what a friend sees, writes a share only when that changes, and stops on request', async () => {
    const johan = fresh();
    const erik = fresh();
    use(johan);
    act(() => useSync.setState({ name: 'Johan' }));
    act(() => useStore.getState().setCollected('bolts', 3));
    mark('debut');
    const share = addShare('Erik');
    await settle();
    expect(server.writes).toEqual([share.id]);
    const view = readFriendPayload(await unseal(share.key, server.records.get(share.id)!.data));
    expect(view).toMatchObject({ name: 'Johan', profiles: { pvp: { tasks: { debut: 'done' } } } });
    expect(JSON.stringify(view)).not.toContain('bolts');

    // Items are not shared: nothing new to write.
    act(() => useStore.getState().setCollected('bolts', 4));
    await settle();
    expect(server.writes).toHaveLength(1);
    mark('shootout');
    await settle();
    expect(server.writes).toHaveLength(2);

    use(erik);
    const added = await addFriend({ id: share.id, key: share.key });
    expect(added).toMatchObject({ ok: true, friend: { name: 'Johan', color: 0 } });
    expect(useSync.getState().friends[0].data?.profiles.pvp.tasks).toEqual({ debut: 'done', shootout: 'done' });
    expect(await addFriend({ id: share.id, key: share.key })).toEqual({ ok: false, why: 'known' });

    use(johan);
    await act(() => removeShare(share.id));
    use(erik);
    await act(() => refreshFriends(true));
    expect(useSync.getState().friends[0].gone).toBe(true);
  });

  it('deletes a share that another device stopped, even if this one wrote it again meanwhile', async () => {
    const pc = fresh();
    const phone = fresh();
    use(pc);
    act(() => turnOn());
    const share = addShare('Erik');
    await settle();
    const me = useSync.getState().me!;
    use(phone);
    await join(me, false);
    expect(useSync.getState().shares.map((s) => s.label)).toEqual(['Erik']);

    use(pc);
    await act(() => removeShare(share.id));
    await settle();
    // The phone had not heard yet, and wrote the share again.
    server.records.set(share.id, { token: share.token, version: 1, updatedAt: new Date().toISOString(), data: 'x' });
    use(phone);
    await act(() => syncNow());
    expect(useSync.getState().shares).toEqual([]);
    await vi.waitFor(() => expect(server.records.has(share.id)).toBe(false));
  });

  it("shows friends where the player is while it is from the raid going on, and not once they turn it off", async () => {
    const johan = fresh();
    const erik = fresh();
    use(johan);
    act(() => useSync.setState({ name: 'Johan' }));
    const share = addShare('Erik');
    await settle();
    const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
    const here: SharedPosition = { mapId: 'customs', mode: 'pvp', x: 120.5, z: -40, q: [0, 0.70711, 0, 0.70711], at: minutesAgo(1) };
    const read = async () => readFriendPayload(await unseal(share.key, server.records.get(share.id)!.data));

    act(() => setPosition(here));
    await settle();
    expect(server.writes).toHaveLength(2);
    expect((await read())?.pos).toEqual(here);
    // The same position again: nothing to write.
    act(() => setPosition({ ...here }));
    await settle();
    expect(server.writes).toHaveLength(2);

    use(erik);
    await addFriend({ id: share.id, key: share.key });
    expect(useSync.getState().friends[0].data?.pos).toEqual(here);

    // Turned off: the share is written without it.
    use(johan);
    await act(() => setSharePosition(false));
    expect((await read())?.pos).toBeUndefined();
    await act(() => setSharePosition(true));
    expect((await read())?.pos).toEqual(here);

    // A screenshot older than a raid is not shown; nor after the raid ends or the player stops
    // following, and that is written at once.
    act(() => setPosition({ ...here, at: minutesAgo(31) }));
    await settle();
    expect((await read())?.pos).toBeUndefined();
    act(() => setPosition(here));
    await settle();
    expect((await read())?.pos).toEqual(here);
    const writes = server.writes.length;
    act(() => setPosition(null));
    await vi.waitFor(() => expect(server.writes).toHaveLength(writes + 1));
    expect((await read())?.pos).toBeUndefined();
    expect(useSync.getState().position).toBeNull();
  });

  it("reads friends' shares more often when asked, but each once at a time", async () => {
    const shared = await server.share('Erik', { level: 10 });
    use(fresh());
    await addFriend(shared);
    const reads = () => server.fetch.mock.calls.filter(([, init]) => !init?.method).length;
    const before = reads();
    // Read moments ago: not again, even every 20 seconds.
    await act(() => refreshFriends(false, 20_000));
    expect(reads()).toBe(before);
    // Read 16 seconds ago: again every 20 seconds, but not every three minutes.
    act(() => useSync.setState((x) => ({ friends: x.friends.map((f) => ({ ...f, fetchedAt: new Date(Date.now() - 16_000).toISOString() })) })));
    await act(() => refreshFriends());
    expect(reads()).toBe(before);
    await act(() => Promise.all([refreshFriends(false, 20_000), refreshFriends(false, 20_000)]));
    expect(reads()).toBe(before + 1);
  });
});

describe('the chat room', () => {
  const view = async (share: { id: string; key: string }) => readFriendPayload(await unseal(share.key, server.records.get(share.id)!.data));

  it('is made the player’s at the server before a friend gets its link, and is the same on their devices', async () => {
    const pc = fresh();
    const phone = fresh();
    use(pc);
    act(() => turnOn());
    const share = addShare('Erik');
    await settle();
    const room = useSync.getState().room!;
    expect(server.rooms.get(room.id)).toMatchObject({ token: room.token });
    // Made theirs before the share with its link was written: no friend can take it first.
    const calls = server.fetch.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);
    expect(calls.indexOf(`PUT ${SERVER}/v1/rooms/${room.id}`)).toBeLessThan(calls.indexOf(`PUT ${SERVER}/v1/profiles/${share.id}`));
    expect((await view(share))?.room).toEqual({ id: room.id, key: room.key });
    expect(server.records.get(share.id)!.data).not.toContain(room.token);
    expect(JSON.stringify(await view(share))).not.toContain(room.token);

    // The phone joins and takes the same room; it makes none of its own.
    const me = useSync.getState().me!;
    use(phone);
    await join(me, false);
    await settle();
    expect(useSync.getState().room).toEqual(room);
    expect(server.rooms.size).toBe(1);
  });

  it('is made again when a share stops, and only the friends left get the new one', async () => {
    const pc = fresh();
    const phone = fresh();
    use(pc);
    act(() => turnOn());
    const erik = addShare('Erik');
    const anna = addShare('Anna');
    await settle();
    const old = useSync.getState().room!;
    const me = useSync.getState().me!;
    use(phone);
    await join(me, false);

    use(pc);
    await act(() => removeShare(erik.id));
    const room = useSync.getState().room!;
    expect(room.id).not.toBe(old.id);
    expect(server.rooms.get(room.id)).toMatchObject({ token: room.token });
    // The old room is removed, after Anna's share has the new one; Erik's share is gone with the old.
    expect(server.rooms.get(old.id)).toBe('gone');
    expect((await view(anna))?.room).toEqual({ id: room.id, key: room.key });
    expect(server.records.has(erik.id)).toBe(false);

    // The phone had not heard, and changed something meanwhile: the old room does not come back.
    use(phone);
    mark('debut');
    await settle();
    expect(useSync.getState().room).toEqual(room);
    use(pc);
    await act(() => syncNow());
    expect(useSync.getState().room).toEqual(room);
    expect(server.rooms.size).toBe(2);

    // The last share stops: no room, on either device, until the player shares again.
    await act(() => removeShare(anna.id));
    expect(useSync.getState().room).toBeNull();
    expect(server.rooms.get(room.id)).toBe('gone');
    use(phone);
    await act(() => syncNow());
    expect(useSync.getState().room).toBeNull();
  });

  it('is made after the next sync when the server could not be reached, and not without a share', async () => {
    use(fresh());
    const online = server.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('/v1/rooms/')) throw new TypeError('Failed to fetch');
        return online(url, init);
      }),
    );
    const share = addShare('Erik');
    await settle();
    expect(useSync.getState().room).toBeNull();
    expect((await view(share))?.room).toBeUndefined();
    vi.stubGlobal('fetch', online);
    await act(() => syncNow());
    await vi.waitFor(() => expect(useSync.getState().room).not.toBeNull());
    await settle();
    expect((await view(share))?.room?.id).toBe(useSync.getState().room!.id);

    // A player who only follows friends has no room.
    use(fresh());
    await addFriend(await server.share('Anna', {}));
    await settle();
    expect(useSync.getState().room).toBeNull();
  });

  it('goes with everything when the player deletes it all, and stays for the other devices when one leaves', async () => {
    use(fresh());
    act(() => turnOn());
    addShare('Erik');
    await settle();
    const kept = useSync.getState().room!;
    act(() => leave());
    expect(useSync.getState().room).toBeNull();
    expect(server.rooms.get(kept.id)).toMatchObject({ token: kept.token });

    use(fresh());
    act(() => turnOn());
    addShare('Anna');
    await settle();
    const room = useSync.getState().room!;
    await act(() => deleteAll());
    expect(server.rooms.get(room.id)).toBe('gone');
    expect(useSync.getState()).toMatchObject({ room: null, removed: { [room.id]: expect.any(String) } });

    // Started again after the record went missing: the shares and the room stay stopped.
    use(fresh());
    act(() => turnOn());
    addShare('Erik');
    await settle();
    const before = useSync.getState().room!;
    act(() => restart());
    expect(useSync.getState().room).toBeNull();
    await vi.waitFor(() => expect(server.rooms.get(before.id)).toBe('gone'));
    await settle();
    expect(useSync.getState().room).toBeNull();
  });
});
