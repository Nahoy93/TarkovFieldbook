// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupI18n } from '../i18n/index.ts';
import { emptyProfile, MODES, type Profile } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { setSyncServer } from './api.ts';
import { unseal } from './crypto.ts';
import { addFriend, addShare, deleteAll, join, leave, quietly, refreshFriends, removeShare, resetEngine, restart, syncNow, turnOn, watchProgress } from './engine.ts';
import { readFriendPayload } from './merge.ts';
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
});
