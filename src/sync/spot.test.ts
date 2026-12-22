// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupI18n } from '../i18n/index.ts';
import { FRESH } from '../map/position.ts';
import { setSyncServer } from './api.ts';
import { unseal } from './crypto.ts';
import { addShare, deleteAll, leave, resetEngine, setPosition, syncNow, turnOn } from './engine.ts';
import { readFriendPayload, type SharedPosition } from './merge.ts';
import { readSpot, resetSpot, setOwnDevices, shareWithDevices, SPOT_EVERY, SPOT_IDLE, spotOf, spotWritten, useSpot, useSpotReading } from './spot.ts';
import { emptySync, useSync } from './state.ts';
import { fakeServer } from './testing.ts';

const SERVER = 'https://sync.example';
const NOW = new Date('2026-12-17T18:30:00Z');
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();
const pos = (x: number, minutesAgo = 0): SharedPosition => ({ mapId: 'woods', mode: 'pvp', x, z: 50, q: [0, 0.70711, 0, 0.70711], at: at(minutesAgo) });

let server: ReturnType<typeof fakeServer>;
/** What the position record holds, opened with its own key. */
const held = async () => {
  const spot = await spotOf(useSync.getState().me!.key);
  const record = server.records.get(spot.id);
  return record ? ((await unseal(spot.key, record.data)) as { v: number; pos?: SharedPosition }) : null;
};
/** Lets the position that is being written reach the server. */
const settle = () => act(() => spotWritten());

beforeAll(() => {
  setupI18n('en');
  setSyncServer(SERVER);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
  server = fakeServer(SERVER);
  vi.stubGlobal('fetch', server.fetch);
  turnOn();
});

afterEach(() => {
  resetEngine();
  useSync.setState(emptySync(), true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the position record of the player’s own devices', () => {
  it('has an address, a token and a key that come from the own record’s key, and give nothing of it away', async () => {
    const key = useSync.getState().me!.key;
    const spot = await spotOf(key);
    expect(spot.id).toMatch(/^[\w-]{22}$/);
    expect(spot.token).toMatch(/^[\w-]{32}$/);
    expect(spot.key).toMatch(/^[\w-]{43}$/);
    expect(await spotOf(key)).toEqual(spot);
    // No part is a piece of the key or of another part.
    for (const part of [spot.id, spot.token, spot.key]) expect(key.includes(part.slice(0, 16))).toBe(false);
    expect(spot.key.startsWith(spot.id)).toBe(false);
    expect(spot.token.startsWith(spot.id)).toBe(false);
    const other = await spotOf(`${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`);
    expect(other.id).not.toBe(spot.id);
    expect(other.key).not.toBe(spot.key);
  });
});

describe('the player’s position on their own devices', () => {
  it('is written at once when a screenshot places the player, and another device reads it', async () => {
    setPosition(pos(100));
    await settle();
    expect((await held())?.pos).toEqual(pos(100));
    // Only the position record was written: nothing waits for the progress to be sent.
    const spot = await spotOf(useSync.getState().me!.key);
    expect(server.writes).toEqual([spot.id]);

    await readSpot();
    expect(useSpot.getState().pos).toEqual(pos(100));

    setPosition(pos(140));
    await settle();
    await readSpot();
    expect(useSpot.getState().pos).toEqual(pos(140));
  });

  it('is taken away when the raid is over, by the device that wrote it and by no other', async () => {
    setPosition(pos(100));
    await settle();
    setPosition(null);
    await settle();
    expect(await held()).toMatchObject({ v: 1 });
    expect((await held())?.pos).toBeUndefined();
    await readSpot();
    expect(useSpot.getState().pos).toBeNull();

    // Another device (it never wrote a position) stops showing its own: the record stays as it is.
    setPosition(pos(180));
    await settle();
    resetSpot();
    const writes = server.writes.length;
    await shareWithDevices(null);
    expect(server.writes).toHaveLength(writes);
    expect((await held())?.pos).toEqual(pos(180));
  });

  it('is not shown once the screenshot is older than a raid', async () => {
    setPosition(pos(100, 10));
    await settle();
    await readSpot();
    expect(useSpot.getState().pos).not.toBeNull();
    vi.setSystemTime(new Date(NOW.getTime() + FRESH));
    await readSpot();
    expect(useSpot.getState().pos).toBeNull();
  });

  it('needs sync to be on, and can be turned off', async () => {
    // Off: the one written is taken away, and no new one is written or read.
    setPosition(pos(100));
    await settle();
    await setOwnDevices(false);
    expect((await held())?.pos).toBeUndefined();
    const writes = server.writes.length;
    setPosition(pos(120));
    await settle();
    expect(server.writes).toHaveLength(writes);
    await readSpot();
    expect(useSpot.getState().pos).toBeNull();

    // On again: where the player is now is written at once.
    await setOwnDevices(true);
    expect((await held())?.pos).toEqual(pos(120));

    // A device that only shares with a friend has no record of its own: nothing is written for devices.
    resetEngine();
    useSync.setState(emptySync(), true);
    server.writes.length = 0;
    addShare('Erik');
    setPosition(pos(200));
    await act(() => vi.advanceTimersByTimeAsync(2500));
    await act(() => syncNow());
    const share = useSync.getState().shares[0];
    expect(new Set(server.writes)).toEqual(new Set([share.id]));
  });

  it('is never in what friends get, only in the record their link does not open', async () => {
    const share = addShare('Erik');
    useSync.setState({ sharePosition: false });
    setPosition(pos(100));
    await act(() => vi.advanceTimersByTimeAsync(2500));
    await act(() => syncNow());
    const friend = readFriendPayload(await unseal(share.key, server.records.get(share.id)!.data));
    expect(friend?.pos).toBeUndefined();
    expect((await held())?.pos).toEqual(pos(100));
    const spot = await spotOf(useSync.getState().me!.key);
    await expect(unseal(share.key, server.records.get(spot.id)!.data)).rejects.toThrow();
  });

  it('is written when the network is back, if it could not be written at once', async () => {
    server.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    setPosition(pos(100));
    await settle();
    expect(await held()).toBeNull();
    await act(() => syncNow());
    await settle();
    expect((await held())?.pos).toEqual(pos(100));
  });

  it('goes from the server when the player leaves sync on this device, or deletes everything', async () => {
    await act(() => syncNow());
    setPosition(pos(100));
    await settle();
    const key = useSync.getState().me!.key;
    const spot = await spotOf(key);
    leave();
    await settle();
    expect(((await unseal(spot.key, server.records.get(spot.id)!.data)) as { pos?: unknown }).pos).toBeUndefined();

    turnOn();
    await act(() => syncNow());
    setPosition(pos(140));
    await settle();
    const again = await spotOf(useSync.getState().me!.key);
    expect(server.records.has(again.id)).toBe(true);
    await deleteAll();
    expect(server.records.has(again.id)).toBe(false);
  });
});

describe('a device that shows a map', () => {
  it('reads the position often while there is one and seldom while there is none, and not while out of sight', async () => {
    // What the other device wrote, as a read finds it (reading the record itself is tried above).
    let there: SharedPosition | null = null;
    const read = vi.fn(async () => useSpot.setState({ pos: there }));
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const { rerender, unmount } = renderHook(({ on }) => useSpotReading(on, read), { initialProps: { on: true } });
    await pass(0);
    expect(read).toHaveBeenCalledTimes(1);
    await pass(SPOT_IDLE - 1);
    expect(read).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(read).toHaveBeenCalledTimes(2);

    // The computer that plays writes a position: the next read finds it, and then the reads come often.
    there = pos(100);
    await pass(SPOT_IDLE);
    expect(read).toHaveBeenCalledTimes(3);
    expect(useSpot.getState().pos).toEqual(pos(100));
    await pass(SPOT_EVERY * 3);
    expect(read).toHaveBeenCalledTimes(6);

    // Out of sight: no reads. Shown again: one at once.
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await pass(SPOT_IDLE * 2);
    expect(read).toHaveBeenCalledTimes(6);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await pass(0);
    expect(read).toHaveBeenCalledTimes(7);

    // A read that fails (no network) is tried again like any other.
    read.mockRejectedValueOnce(new Error('offline'));
    await pass(SPOT_EVERY);
    expect(read).toHaveBeenCalledTimes(8);
    await pass(SPOT_EVERY);
    expect(read).toHaveBeenCalledTimes(9);

    // The map no longer shows, or this device places the player itself: no more reads, and nothing shown.
    rerender({ on: false });
    expect(useSpot.getState().pos).toBeNull();
    await pass(SPOT_IDLE * 2);
    expect(read).toHaveBeenCalledTimes(9);
    unmount();
    visibility.mockRestore();
  });
});
