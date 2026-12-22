/**
 * Keeps the progress in step with the sync server. A change on this device is sent a moment after it
 * is made; the other devices' changes are read every minute and when the app shows; what friends see
 * is written to each share when it changes, the player's position from a new screenshot too; the
 * friends' shares are read every few minutes, and more often while the map shows where friends are.
 * A player who shares gets a chat room (sync/chat.ts), whose link goes to the friends in the shares.
 * Nothing is sent before the player turns sync on or shares with a friend, and nothing when the site
 * has no sync server.
 */
import { fromOtherWindow } from '../app/windows.ts';
import type { GameMode } from '../data/types.ts';
import i18n from '../i18n/index.ts';
import { FRESH } from '../map/position.ts';
import { MODES, type Profile } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { claimRoom, deleteRecord, deleteRoom, OfflineError, readRecord, syncServer, writeRecord, type ServerError } from './api.ts';
import { newKey, randomText, seal, unseal } from './crypto.ts';
import {
  FRIEND_COLORS,
  forFriends,
  MAX_NAME,
  mergePayload,
  newerRoom,
  readDevicePayload,
  readFriendPayload,
  type DevicePayload,
  type FriendLink,
  type OwnRoom,
  type SharedPosition,
  type Share,
} from './merge.ts';
import { watchPosition } from './position.ts';
import { deleteSpot, resetSpot, retrySpot, shareWithDevices } from './spot.ts';
import { useSync, type Friend, type SyncStatus } from './state.ts';

/** How long after a change it is sent, and how often the other devices and the friends are read. */
export const PUSH_DELAY = 2000;
export const PULL_EVERY = 60_000;
export const FRIENDS_EVERY = 180_000;

/** The changes made on this device, counted, so a change made while sending stays to send. */
let edits = 0;
/** Progress being put in from the server: not a change of this device. */
let applying = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let positionTimer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;
let reading: Promise<void> | null = null;
let making: Promise<void> | null = null;

const setStatus = (status: SyncStatus) => useSync.setState({ status });

/** Everything this device's own record holds. */
export function devicePayload(): DevicePayload {
  const s = useSync.getState();
  return {
    v: 1,
    name: s.name,
    updatedAt: new Date().toISOString(),
    profiles: useStore.getState().profiles,
    shares: s.shares,
    friends: s.friends.map(({ id, key, name, added, color, hidden }) => ({ id, key, name, added, color, ...(hidden && { hidden }) })),
    removed: s.removed,
    ...(s.room && { room: s.room }),
  };
}

/** Changes the progress without it counting as a change on this device (it came from the server). */
export function quietly(fn: () => void) {
  applying = true;
  try {
    fn();
  } finally {
    applying = false;
  }
}

/** Takes the server's payload as this device's: the progress, the name, the shares and the friends. */
function adopt(p: DevicePayload) {
  const mine = useStore.getState().profiles;
  // The game account the log named stays on the device that read it.
  const profiles = Object.fromEntries(
    MODES.map((m) => [m, { ...p.profiles[m], ...(!p.profiles[m].accountId && mine[m].accountId && { accountId: mine[m].accountId }) }]),
  ) as Record<GameMode, Profile>;
  quietly(() => useStore.setState({ profiles }));
  const s = useSync.getState();
  const known = new Map(s.friends.map((f) => [f.id, f]));
  // A share another device stopped: deleted here too, in case this device wrote it again meanwhile.
  for (const share of s.shares) if (p.removed[share.id]) void deleteRecord(share.id, share.token).catch(() => undefined);
  // The chat room: another device's newer one wins (both were made at once), and one it replaced goes.
  const room = newerRoom(p.room, s.room, p.removed) ?? null;
  if (s.room && s.room.id !== room?.id) void deleteRoom(s.room.id, s.room.token).catch(() => undefined);
  useSync.setState({
    name: p.name,
    shares: p.shares,
    friends: p.friends.map((f) => ({ ...known.get(f.id), ...f })),
    removed: p.removed,
    room,
  });
}

/** Something on this device changed: it is sent in a moment. */
export function changed() {
  edits += 1;
  useSync.setState({ dirty: true });
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void syncNow();
  }, PUSH_DELAY);
}

function failed(error: unknown) {
  setStatus(error instanceof OfflineError ? 'offline' : 'error');
  if (!(error instanceof OfflineError)) console.error('sync:', error);
}

/** A short fingerprint of a text (FNV-1a), to see whether a share's view changed. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + text.length.toString(36);
}

/** The player's position while friends may see it: shown by the player, and from the raid going on. */
function sharedPosition(): SharedPosition | null {
  const { position, sharePosition } = useSync.getState();
  return sharePosition && position && Date.now() - Date.parse(position.at) <= FRESH ? position : null;
}

/** Writes what friends see to each share whose view changed since it was last written. */
async function pushShares() {
  const s = useSync.getState();
  if (!s.shares.length) return;
  const profiles = useStore.getState().profiles;
  const pos = sharedPosition();
  const view = {
    name: s.name,
    profiles: Object.fromEntries(MODES.map((m) => [m, forFriends(profiles[m])])),
    ...(pos && { pos }),
    ...(s.room && { room: { id: s.room.id, key: s.room.key } }),
  };
  const print = fingerprint(JSON.stringify(view));
  for (const share of s.shares) {
    if (useSync.getState().sent[share.id] === print) continue;
    const data = await seal(share.key, { v: 1, updatedAt: new Date().toISOString(), ...view });
    await writeRecord(share.id, share.token, data, null);
    useSync.setState((x) => ({ sent: { ...x.sent, [share.id]: print } }));
  }
}

/** Sends this device's record; on a newer one at the server, merges the two and sends again. */
async function push() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const me = useSync.getState().me;
    if (!me) return;
    const counted = edits;
    const result = await writeRecord(me.id, me.token, await seal(me.key, devicePayload()), me.version);
    if (result.ok) {
      useSync.setState({ me: { ...me, version: result.version, syncedAt: result.updatedAt }, dirty: edits !== counted });
      return;
    }
    if (!result.current) {
      setStatus('gone');
      return;
    }
    const theirs = readDevicePayload(await unseal(me.key, result.current.data));
    if (!theirs) throw new Error('unreadable record');
    adopt(mergePayload(devicePayload(), theirs));
    useSync.setState({ me: { ...me, version: result.current.version } });
  }
}

/** One round: read the own record, take or merge what is new there, send what is new here, then the shares. */
async function round() {
  const me = useSync.getState().me;
  if (me) {
    // A new record (version 0) is not on the server yet: nothing to read.
    const record = me.version > 0 ? await readRecord(me.id) : null;
    if (!record && me.version > 0) {
      setStatus('gone');
      return;
    }
    if (record && record.version !== me.version) {
      const theirs = readDevicePayload(await unseal(me.key, record.data));
      if (!theirs) throw new Error('unreadable record');
      adopt(useSync.getState().dirty ? mergePayload(devicePayload(), theirs) : theirs);
      useSync.setState((x) => ({ me: x.me && { ...x.me, version: record.version, syncedAt: record.updatedAt } }));
    }
    if (useSync.getState().dirty) await push();
    if (useSync.getState().status === 'gone') return;
  } else if (useSync.getState().dirty) useSync.setState({ dirty: false });
  await pushShares();
  setStatus(useSync.getState().me || useSync.getState().shares.length ? 'ok' : 'off');
  void ensureRoom();
  // The server answers: a position for the player's own devices that could not be written is tried again.
  void retrySpot();
}

/** Syncs now, one round at a time; a call during a round runs one more after it. */
export function syncNow(): Promise<void> {
  if (!syncServer()) return Promise.resolve();
  const s = useSync.getState();
  if (s.status === 'gone' || (!s.me && !s.shares.length)) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  setStatus('busy');
  running = (async () => {
    try {
      do {
        again = false;
        await round();
      } while (again);
    } catch (error) {
      failed(error);
    } finally {
      running = null;
    }
  })();
  return running;
}

/**
 * Reads the friends' shares: each at most every `every` milliseconds (FRIENDS_EVERY, or more often
 * while the map shows where friends are), or all of them now (`all`). One read at a time.
 */
export async function refreshFriends(all = false, every = FRIENDS_EVERY): Promise<void> {
  if (!syncServer()) return;
  while (reading) await reading;
  const run = readFriends(all, every);
  reading = run;
  try {
    await run;
  } finally {
    if (reading === run) reading = null;
  }
}

async function readFriends(all: boolean, every: number): Promise<void> {
  const now = Date.now();
  for (const friend of useSync.getState().friends) {
    if (!all && friend.fetchedAt && now - Date.parse(friend.fetchedAt) < every - Math.min(5000, every / 4)) continue;
    try {
      const record = await readRecord(friend.id);
      const data = record ? readFriendPayload(await unseal(friend.key, record.data)) : null;
      const fetchedAt = new Date().toISOString();
      useSync.setState((x) => ({
        friends: x.friends.map((f) =>
          f.id !== friend.id ? f : record ? { ...f, ...(data && { data, name: data.name || f.name }), fetchedAt, gone: undefined } : { ...f, fetchedAt, gone: true },
        ),
      }));
    } catch {
      // No network, or a damaged share: what it said last stays.
    }
  }
}

let watching = false;
let started = false;

/**
 * Counts every change of the progress on this device as one to send: not one read from another window
 * of the app (an installed app and a browser tab), which sends it itself.
 */
export function watchProgress() {
  if (watching) return;
  watching = true;
  useStore.subscribe((s, before) => {
    if (s.profiles !== before.profiles && !applying && !fromOtherWindow()) changed();
  });
}

/**
 * The player's position from their screenshots, for the shares (null: none): written a moment
 * later, when friends may see it; once gone, at once, so friends stop seeing it even if the app
 * closes right after. The player's own devices get it at once (sync/spot.ts).
 */
export function setPosition(position: SharedPosition | null) {
  const s = useSync.getState();
  if (JSON.stringify(s.position) === JSON.stringify(position)) return;
  useSync.setState({ position });
  void shareWithDevices(position);
  if (!s.sharePosition || !s.shares.length) return;
  if (positionTimer) clearTimeout(positionTimer);
  positionTimer = null;
  if (!position) {
    void syncNow();
    return;
  }
  positionTimer = setTimeout(() => {
    positionTimer = null;
    void syncNow();
  }, PUSH_DELAY);
}

/** Starts syncing for the app's life: called once at the start. */
export function startSync() {
  if (started || !syncServer()) return;
  started = true;
  watchProgress();
  watchPosition(setPosition);
  const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
  setInterval(() => visible() && void syncNow(), PULL_EVERY);
  setInterval(() => visible() && void refreshFriends(), FRIENDS_EVERY);
  document.addEventListener('visibilitychange', () => {
    if (!visible()) return;
    void syncNow();
    void refreshFriends();
  });
  addEventListener('online', () => void syncNow());
  void syncNow();
  void refreshFriends(true);
}

/* ---------- What the player does ---------- */

/** Turns sync on for this device: a new own record with all its progress. */
export function turnOn() {
  useSync.setState({ me: { id: randomText(), token: randomText(24), key: newKey(), version: 0 }, status: 'ok' });
  changed();
}

/** This device stops syncing; the others go on, and go on writing the shares and the chat (this device no longer does). */
export function leave() {
  // A position this device wrote for the player's other devices goes with it.
  void shareWithDevices(null);
  useSync.setState({ me: null, shares: [], sent: {}, room: null, status: 'off', dirty: false });
}

/** Deletes the own record, every share and the chat room from the server: all devices stop, and no friend sees anything. */
export async function deleteAll(): Promise<void> {
  const s = useSync.getState();
  if (s.me) await deleteRecord(s.me.id, s.me.token);
  if (s.me) await deleteSpot(s.me.key).catch(() => undefined);
  for (const share of s.shares) await deleteRecord(share.id, share.token);
  if (s.room) await deleteRoom(s.room.id, s.room.token);
  const at = new Date().toISOString();
  const gone = [...s.shares.map((sh) => sh.id), ...(s.room ? [s.room.id] : [])];
  useSync.setState((x) => ({ me: null, shares: [], sent: {}, room: null, removed: { ...x.removed, ...Object.fromEntries(gone.map((id) => [id, at])) }, status: 'off', dirty: false }));
}

/**
 * After the own record went missing (deleted, or unused for too long): sends this device's progress as
 * a new start, with the same link. The shares and the chat room stay stopped; friends get new links if
 * the player wants.
 */
export function restart() {
  const at = new Date().toISOString();
  const room = useSync.getState().room;
  if (room) void deleteRoom(room.id, room.token).catch(() => undefined);
  useSync.setState((x) => ({
    me: x.me && { ...x.me, version: 0 },
    shares: [],
    sent: {},
    room: null,
    removed: { ...x.removed, ...Object.fromEntries([...x.shares.map((sh) => sh.id), ...(room ? [room.id] : [])].map((id) => [id, at])) },
    status: 'ok',
  }));
  changed();
}

export type JoinResult = 'ok' | 'missing' | 'offline' | 'error';

/**
 * Joins this device to the record a pairing link names. `merge` keeps this device's progress too;
 * otherwise the record's progress replaces it.
 */
export async function join(link: { id: string; token: string; key: string }, merge: boolean): Promise<JoinResult> {
  try {
    const record = await readRecord(link.id);
    if (!record) return 'missing';
    const theirs = readDevicePayload(await unseal(link.key, record.data));
    if (!theirs) return 'error';
    adopt(merge ? mergePayload(devicePayload(), theirs) : theirs);
    useSync.setState({ me: { ...link, version: record.version, syncedAt: record.updatedAt }, status: 'ok' });
    if (merge) changed();
    else useSync.setState({ dirty: false });
    return 'ok';
  } catch (error) {
    return error instanceof OfflineError ? 'offline' : 'error';
  }
}

/** The name friends see. */
export function setName(name: string) {
  useSync.setState({ name: name.slice(0, MAX_NAME) });
  changed();
}

/** A new link for one friend. */
export function addShare(label: string): Share {
  const share: Share = { id: randomText(), token: randomText(24), key: newKey(), label: label.trim().slice(0, MAX_NAME), created: new Date().toISOString() };
  useSync.setState((x) => ({ shares: [...x.shares, share] }));
  changed();
  void ensureRoom();
  return share;
}

/** Stops sharing with one friend: their link no longer works, and they no longer hear the chat. */
export async function removeShare(id: string): Promise<void> {
  const share = useSync.getState().shares.find((s) => s.id === id);
  useSync.setState((x) => {
    const { [id]: _sent, ...sent } = x.sent;
    return { shares: x.shares.filter((s) => s.id !== id), removed: { ...x.removed, [id]: new Date().toISOString() }, sent };
  });
  changed();
  if (!share) return;
  await deleteRecord(share.id, share.token).catch(() => undefined);
  // That friend had the chat room's link: the friends who are left get a new room.
  await replaceRoom();
}

/**
 * Makes the player's chat room when they share with a friend and have none, and makes it theirs at
 * the server before any friend gets its link (in the shares, written after): no friend can take it
 * first and write as them. Without a network, it is tried again after the next sync.
 */
export function ensureRoom(): Promise<void> {
  const s = useSync.getState();
  if (!syncServer() || s.room || !s.shares.length) return Promise.resolve();
  making ??= (async () => {
    const room: OwnRoom = { id: randomText(), token: randomText(24), key: newKey(), created: new Date().toISOString() };
    try {
      await claimRoom(room.id, room.token);
    } catch {
      return;
    }
    // Another device's room came meanwhile: this one is not needed.
    if (useSync.getState().room) {
      void deleteRoom(room.id, room.token).catch(() => undefined);
      return;
    }
    useSync.setState({ room });
    changed();
  })().finally(() => {
    making = null;
  });
  return making;
}

/**
 * A new chat room in place of the player's: after a share stopped (that friend had the old room's
 * link), or when the room is gone at the server. Nothing more is written in the old room from now;
 * it is removed at the server once the friends' shares have the new one, and the devices that still
 * listen there are told, so that they read the new link.
 */
export async function replaceRoom(): Promise<void> {
  const old = useSync.getState().room;
  if (old) useSync.setState((x) => ({ room: null, removed: { ...x.removed, [old.id]: new Date().toISOString() } }));
  changed();
  await ensureRoom();
  await syncNow();
  if (old) await deleteRoom(old.id, old.token).catch(() => undefined);
}

export type AddFriendResult = { ok: true; friend: Friend } | { ok: false; why: 'missing' | 'offline' | 'error' | 'self' | 'known' };

/** Adds a friend from their link, with what their share says now. */
export async function addFriend(link: { id: string; key: string }): Promise<AddFriendResult> {
  const s = useSync.getState();
  if (s.shares.some((x) => x.id === link.id)) return { ok: false, why: 'self' };
  if (s.friends.some((x) => x.id === link.id)) return { ok: false, why: 'known' };
  try {
    const record = await readRecord(link.id);
    if (!record) return { ok: false, why: 'missing' };
    const data = readFriendPayload(await unseal(link.key, record.data));
    if (!data) return { ok: false, why: 'error' };
    const used = new Set(s.friends.map((f) => f.color));
    const color = [...Array(FRIEND_COLORS).keys()].find((c) => !used.has(c)) ?? s.friends.length % FRIEND_COLORS;
    const friend: Friend = {
      id: link.id,
      key: link.key,
      name: data.name || i18n.t('sync.friendNoName'),
      added: new Date().toISOString(),
      color,
      data,
      fetchedAt: new Date().toISOString(),
    };
    useSync.setState((x) => ({ friends: [...x.friends, friend] }));
    changed();
    return { ok: true, friend };
  } catch (error) {
    return { ok: false, why: error instanceof OfflineError ? 'offline' : 'error' };
  }
}

export function removeFriend(id: string) {
  useSync.setState((x) => ({ friends: x.friends.filter((f) => f.id !== id), removed: { ...x.removed, [id]: new Date().toISOString() } }));
  changed();
}

/** Brings a removed friend back (the undo of removeFriend): added again now, so the removal no longer counts. */
export function restoreFriend(friend: Friend) {
  useSync.setState((x) => ({
    friends: x.friends.some((f) => f.id === friend.id) ? x.friends : [...x.friends, { ...friend, added: new Date().toISOString() }],
  }));
  changed();
}

/** Lets friends see the player's position, or not (a share without it is written at once). */
export function setSharePosition(on: boolean): Promise<void> {
  useSync.setState({ sharePosition: on });
  return syncNow();
}

/** Shows a friend on the map, or not. */
export function toggleFriend(id: string) {
  useSync.setState((x) => ({ friends: x.friends.map((f) => (f.id === id ? { ...f, hidden: f.hidden ? undefined : true } : f)) }));
  changed();
}

/** For the tests: the engine as if the app had just started. */
export function resetEngine() {
  resetSpot();
  edits = 0;
  applying = false;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  if (positionTimer) clearTimeout(positionTimer);
  positionTimer = null;
  running = null;
  again = false;
  reading = null;
  making = null;
}

export type { FriendLink, ServerError };
