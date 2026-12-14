/**
 * What is shared, and how two copies of it become one. A device's own record holds all the progress,
 * the links given to friends and the friends' links; a friend's share holds only what a friend
 * sees. When two devices changed the progress before either synced, the two are merged: progress
 * wins (a quest done on either is done, the higher level counts), and the device that merges keeps
 * its own value where the two differ in another way.
 */
import type { GameMode } from '../data/types.ts';
import { MODES, sanitizeProfile, type Profile } from '../state/profile.ts';

/** A link given to one friend: its own record, written by the player's devices. */
export interface Share {
  id: string;
  token: string;
  key: string;
  /** Whom it was given to, as the player wrote it. */
  label: string;
  created: string;
}

/** A friend's link: their share, which the app reads. */
export interface FriendLink {
  id: string;
  key: string;
  /** The friend's name, as their share gives it. */
  name: string;
  added: string;
  /** Their colour on the map (an index into the friend colours). */
  color: number;
  /** Left off the map. */
  hidden?: boolean;
}

/** What a friend sees of one mode's progress. */
export type FriendView = Pick<Profile, 'faction' | 'level' | 'tasks' | 'started' | 'objectives' | 'hideout' | 'traders'>;

/**
 * Where the player is, from their newest screenshot in the game, for friends to see on the same map.
 * A screenshot's name has no map: this is the map the player's own app put it on.
 */
export interface SharedPosition {
  mapId: string;
  mode: GameMode;
  /** The position in the game, in metres (x and z), and the rotation (a quaternion), as the screenshot's name has them. */
  x: number;
  z: number;
  q: [number, number, number, number];
  /** When the screenshot was taken (ISO time). */
  at: string;
}

/** A player's chat room (see sync/chat.ts): what friends get in the share, to listen. */
export interface RoomLink {
  id: string;
  key: string;
}

/** The player's own chat room: with the token their devices post with, and when it was made. */
export interface OwnRoom extends RoomLink {
  token: string;
  created: string;
}

export interface FriendPayload {
  v: 1;
  name: string;
  updatedAt: string;
  profiles: Record<GameMode, FriendView>;
  /** Where they are, while they show it (from a screenshot of the raid going on). */
  pos?: SharedPosition;
  /** Their chat room, where they write to the friends they share with. */
  room?: RoomLink;
}

export interface DevicePayload {
  v: 1;
  name: string;
  updatedAt: string;
  profiles: Record<GameMode, Profile>;
  shares: Share[];
  friends: FriendLink[];
  /**
   * Shares and friends removed, by id, with when: a device that still has one does not bring it back,
   * but a friend added again after that stays.
   */
  removed: Removed;
  /** The player's chat room, the same on all their devices (none on devices from before the chat). */
  room?: OwnRoom;
}

/** Removed shares, friends and replaced chat rooms: id → when (ISO time). */
export type Removed = Record<string, string>;

/** How many removals are remembered: the oldest go first. */
export const MAX_REMOVED = 300;

export const MAX_NAME = 32;

/** How many colours friends have on the map (--fr0 … --fr5 in the styles). */
export const FRIEND_COLORS = 6;

export const forFriends = (p: Profile): FriendView => ({
  faction: p.faction,
  level: p.level,
  tasks: p.tasks,
  started: p.started,
  objectives: p.objectives,
  hideout: p.hideout,
  traders: p.traders,
});

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const LINK = /^[\w-]{22}$/;
const KEY = /^[\w-]{43}$/;

function shares(value: unknown): Share[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isObject).flatMap((s) =>
    LINK.test(String(s.id)) && /^[\w-]{22,64}$/.test(String(s.token)) && KEY.test(String(s.key))
      ? [{ id: String(s.id), token: String(s.token), key: String(s.key), label: text(s.label, MAX_NAME), created: text(s.created, 40) }]
      : [],
  );
}

export function friendLinks(value: unknown): FriendLink[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isObject).flatMap((f) =>
    LINK.test(String(f.id)) && KEY.test(String(f.key))
      ? [
          {
            id: String(f.id),
            key: String(f.key),
            name: text(f.name, MAX_NAME),
            added: text(f.added, 40),
            color: Number.isInteger(f.color) ? Math.abs(Number(f.color)) % 64 : 0,
            ...(f.hidden === true && { hidden: true as const }),
          },
        ]
      : [],
  );
}

/** Removals with a valid id and time, the newest MAX_REMOVED. */
export function readRemoved(value: unknown): Removed {
  if (!isObject(value)) return {};
  const valid = Object.entries(value).filter(
    (entry): entry is [string, string] => LINK.test(entry[0]) && typeof entry[1] === 'string' && entry[1].length <= 40 && !Number.isNaN(Date.parse(entry[1])),
  );
  return Object.fromEntries(valid.sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0)).slice(0, MAX_REMOVED));
}

/** A chat room's link with a valid id and key, or null. */
export function readRoomLink(value: unknown): RoomLink | null {
  return isObject(value) && LINK.test(String(value.id)) && KEY.test(String(value.key)) ? { id: String(value.id), key: String(value.key) } : null;
}

/** The player's own chat room with valid values, or null. */
export function readOwnRoom(value: unknown): OwnRoom | null {
  const link = readRoomLink(value);
  if (!link || !isObject(value) || !/^[\w-]{22,64}$/.test(String(value.token))) return null;
  const { created } = value;
  if (typeof created !== 'string' || created.length > 40 || Number.isNaN(Date.parse(created))) return null;
  return { ...link, token: String(value.token), created };
}

/**
 * The room two copies keep: none that was replaced (its id is among the removals: a friend who was
 * stopped had its link), else the newer, and the same on both when two were made at once.
 */
export function newerRoom(a: OwnRoom | null | undefined, b: OwnRoom | null | undefined, removed: Removed): OwnRoom | undefined {
  const [x, y] = [a, b].map((room) => (room && !removed[room.id] ? room : undefined));
  if (!x || !y) return x ?? y;
  return x.created > y.created || (x.created === y.created && x.id < y.id) ? x : y;
}

/** A device payload from the server, with only valid values. */
export function readDevicePayload(value: unknown): DevicePayload | null {
  if (!isObject(value) || value.v !== 1 || !isObject(value.profiles)) return null;
  const profiles = value.profiles;
  const room = readOwnRoom(value.room);
  return {
    v: 1,
    name: text(value.name, MAX_NAME),
    updatedAt: text(value.updatedAt, 40),
    profiles: Object.fromEntries(MODES.map((m) => [m, sanitizeProfile(profiles[m])])) as Record<GameMode, Profile>,
    shares: shares(value.shares),
    friends: friendLinks(value.friends),
    removed: readRemoved(value.removed),
    ...(room && { room }),
  };
}

/** A shared position with only valid values, or null. */
export function readPosition(value: unknown): SharedPosition | null {
  if (!isObject(value)) return null;
  const { mapId, mode, x, z, q, at } = value;
  const metres = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 100_000;
  const part = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 2;
  if (typeof mapId !== 'string' || !/^[\w-]{1,60}$/.test(mapId) || !MODES.includes(mode as GameMode)) return null;
  if (!metres(x) || !metres(z) || !Array.isArray(q) || q.length !== 4 || !q.every(part)) return null;
  if (typeof at !== 'string' || at.length > 40 || Number.isNaN(Date.parse(at))) return null;
  return { mapId, mode: mode as GameMode, x, z, q: [q[0], q[1], q[2], q[3]], at };
}

/** A friend's share from the server, with only valid values. */
export function readFriendPayload(value: unknown): FriendPayload | null {
  if (!isObject(value) || value.v !== 1 || !isObject(value.profiles)) return null;
  const profiles = value.profiles;
  const pos = readPosition(value.pos);
  const room = readRoomLink(value.room);
  return {
    v: 1,
    name: text(value.name, MAX_NAME),
    updatedAt: text(value.updatedAt, 40),
    profiles: Object.fromEntries(MODES.map((m) => [m, forFriends(sanitizeProfile(profiles[m]))])) as Record<GameMode, FriendView>,
    ...(pos && { pos }),
    ...(room && { room }),
  };
}

const higher = (mine: Record<string, number>, theirs: Record<string, number>) => {
  const out = { ...theirs };
  for (const [key, n] of Object.entries(mine)) out[key] = Math.max(n, out[key] ?? 0);
  return out;
};

/** Two copies of one mode's progress as one: progress wins, else this device's value. */
export function mergeProfile(mine: Profile, theirs: Profile): Profile {
  const tasks = { ...theirs.tasks, ...mine.tasks };
  const started = { ...theirs.started, ...mine.started };
  for (const id of Object.keys(started)) if (tasks[id]) delete started[id];
  return {
    ...theirs,
    ...mine,
    faction: mine.faction ?? theirs.faction,
    level: Math.max(mine.level, theirs.level),
    tasks,
    started,
    objectives: { ...theirs.objectives, ...mine.objectives },
    hideout: higher(mine.hideout, theirs.hideout),
    traders: higher(mine.traders, theirs.traders),
    items: { ...theirs.items, ...mine.items },
    skills: higher(mine.skills, theirs.skills),
    story: {
      goal: mine.story.goal ?? theirs.story.goal,
      choices: { ...theirs.story.choices, ...mine.story.choices },
      checks: { ...theirs.story.checks, ...mine.story.checks },
    },
    timers: { ...theirs.timers, ...mine.timers },
  };
}

/**
 * Lists by id: this device's entry where both have one, none removed after it was added (`since`
 * gives when an entry was added).
 */
function union<T extends { id: string }>(mine: T[], theirs: T[], removed: Removed, since: (x: T) => string): T[] {
  const out = new Map<string, T>();
  for (const x of [...theirs, ...mine]) {
    const gone = removed[x.id];
    if (!gone || since(x) > gone) out.set(x.id, x);
  }
  return [...out.values()];
}

/** Both devices' removals: the later time where both removed one. */
function bothRemoved(mine: Removed, theirs: Removed): Removed {
  const out = { ...theirs };
  for (const [id, at] of Object.entries(mine)) if (!out[id] || at > out[id]) out[id] = at;
  return readRemoved(out);
}

/** This device's payload and the server's, as one. */
export function mergePayload(mine: DevicePayload, theirs: DevicePayload): DevicePayload {
  const removed = bothRemoved(mine.removed, theirs.removed);
  const room = newerRoom(mine.room, theirs.room, removed);
  return {
    v: 1,
    name: mine.name || theirs.name,
    updatedAt: mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt,
    profiles: Object.fromEntries(MODES.map((m) => [m, mergeProfile(mine.profiles[m], theirs.profiles[m])])) as Record<GameMode, Profile>,
    shares: union(mine.shares, theirs.shares, removed, (x) => x.created),
    friends: union(mine.friends, theirs.friends, removed, (x) => x.added),
    removed,
    ...(room && { room }),
  };
}
