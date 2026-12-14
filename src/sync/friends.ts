/**
 * What the friends' shares say, for the map and the overview: each friend's active quests in the
 * shown mode, worked out from their progress like the player's own; the player's quests they share;
 * their quests on a map that the player does not have; and where they are, while they show it.
 */
import { useMemo } from 'react';
import type { GameMode, MapData, MapPlan, Task } from '../data/types.ts';
import { computeTaskStates, isChosenAway, isForFaction } from '../domain/quests.ts';
import { FRESH, placeShot } from '../map/position.ts';
import { pinDone, questsOnMap, type QuestOnMap } from '../map/quests.ts';
import type { MapInfo, Model } from '../app/model.ts';
import { FRIEND_COLORS } from './merge.ts';
import { useSync, type Friend } from './state.ts';

/** A friend's colour on the map, as a style value. */
export const friendColor = (color: number) => `var(--fr${color % FRIEND_COLORS})`;

/** Names as a list in the language shown ("Erik och Anna"). */
export const nameList = (lang: string, names: string[]) =>
  typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(lang, { type: 'conjunction' }).format(names) : names.join(', ');

export interface FriendQuests {
  id: string;
  name: string;
  color: number;
  level: number;
  /** Their active quests: available, maybe available or started, and not ruled out by a choice. */
  active: Set<string>;
  /** The objectives they ticked. */
  objectives: Record<string, true>;
}

/**
 * The friends to show and their active quests in a mode: not hidden, still sharing, and with
 * progress in that mode (a friend who plays another mode would only add the first quests).
 */
export function friendQuests(friends: Friend[], mode: GameMode, tasks: Task[]): FriendQuests[] {
  return friends.flatMap((f) => {
    const view = f.data?.profiles[mode];
    if (f.hidden || f.gone || !view) return [];
    if (!Object.keys(view.tasks).length && !Object.keys(view.started).length && view.level <= 1) return [];
    const theirs = tasks.filter((t) => isForFaction(t, view.faction));
    const states = computeTaskStates(theirs, { faction: view.faction, level: view.level, tasks: view.tasks, traders: view.traders, started: view.started });
    const active = new Set<string>();
    for (const t of theirs) {
      const s = states.get(t.id);
      if (!s || isChosenAway(s)) continue;
      const open = s.status === 'available' || s.status === 'maybe';
      const started = !!view.started[t.id] && s.status !== 'done' && s.status !== 'failed';
      if (open || started) active.add(t.id);
    }
    return [{ id: f.id, name: f.name, color: f.color, level: view.level, active, objectives: view.objectives }];
  });
}

/** A friends' quest on a map that the player does not have active, with the friends who have it. */
export interface TheirQuest extends QuestOnMap {
  friends: FriendQuests[];
}

export interface FriendsOnMap {
  /** The player's quests here that friends have active too: quest id → those friends. */
  shared: Map<string, FriendQuests[]>;
  /** The friends' quests here that the player does not have active, the most shared first. */
  theirs: TheirQuest[];
}

export function friendsOnMap(friends: FriendQuests[], mine: QuestOnMap[], mapId: string, tasks: Map<string, Task>, extra?: MapData): FriendsOnMap {
  const shared = new Map<string, FriendQuests[]>();
  const own = new Set(mine.map((q) => q.task.id));
  for (const q of mine) {
    const who = friends.filter((f) => f.active.has(q.task.id));
    if (who.length) shared.set(q.task.id, who);
  }
  const ids = new Set<string>();
  for (const f of friends) for (const id of f.active) if (!own.has(id)) ids.add(id);
  const list = [...ids].flatMap((id) => tasks.get(id) ?? []);
  const theirs = questsOnMap(list, mapId, extra)
    .map((q) => ({ ...q, friends: friends.filter((f) => f.active.has(q.task.id)) }))
    .sort((a, b) => b.friends.length - a.friends.length || a.task.name.localeCompare(b.task.name));
  return { shared, theirs };
}

/** Whether every friend who has the quest has ticked what a pin is for. */
export const friendsDone = (q: TheirQuest, index: number) => q.friends.every((f) => pinDone(q.task, q.pins[index], f.objectives));

/** For each map with any, the player's active quests there that friends share, the most first. */
export function sharedByMap(maps: MapInfo[], friends: FriendQuests[]): { info: MapInfo; count: number; friends: FriendQuests[] }[] {
  return maps
    .flatMap((info) => {
      const who = new Set<FriendQuests>();
      let count = 0;
      for (const q of info.quests) {
        const with_ = friends.filter((f) => f.active.has(q.task.id));
        if (!with_.length) continue;
        count += 1;
        with_.forEach((f) => who.add(f));
      }
      return count ? [{ info, count, friends: friends.filter((f) => who.has(f)) }] : [];
    })
    .sort((a, b) => b.count - a.count || b.friends.length - a.friends.length);
}

/** The friends shown with the model's mode and data, worked out again when a share changes. */
export function useFriendQuests(m: Model): FriendQuests[] {
  const friends = useSync((s) => s.friends);
  const mode = m.b.mode;
  const tasks = m.b.data.tasks;
  return useMemo(() => friendQuests(friends, mode, tasks), [friends, mode, tasks]);
}

/** How often the friends are read while the map is open and someone shows where they are. */
export const POSITIONS_EVERY = 20_000;

/** A friend's position on a map's picture, from their newest screenshot. */
export interface FriendPosition {
  id: string;
  name: string;
  color: number;
  x: number;
  y: number;
  /** Degrees on the picture: 0 is right, 90 is down. */
  heading?: number;
  /** When the screenshot was taken (ISO time). */
  at: string;
}

/** Whether a position is from the raid going on (a clock a little ahead counts as now). */
const fresh = (at: string, now: number) => now - Date.parse(at) <= FRESH;

/** The friends shown on the map who show where they are on this map, in this mode, from the raid going on. */
export function friendsHere(friends: Friend[], mode: GameMode, mapId: string, plan: Pick<MapPlan, 'width' | 'height' | 'position'> | undefined, now: number): FriendPosition[] {
  if (!plan) return [];
  return friends.flatMap((f) => {
    const pos = f.data?.pos;
    if (f.hidden || f.gone || !pos || pos.mode !== mode || pos.mapId !== mapId || !fresh(pos.at, now)) return [];
    const placed = placeShot(plan, pos);
    return placed ? [{ id: f.id, name: f.name, color: f.color, ...placed, at: pos.at }] : [];
  });
}

/** Whether a friend shown on the map shows where they are now, on any map. */
export const anyFriendPlaced = (friends: Friend[], now: number) => friends.some((f) => !f.hidden && !f.gone && !!f.data?.pos && fresh(f.data.pos.at, now));
