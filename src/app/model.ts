/**
 * Loads the snapshot of the chosen game mode and the maps, and works out everything the pages show
 * from them and the player's progress, with the game logic in src/domain. Nothing here is worded:
 * the pages put it into the chosen language.
 */
import { useEffect, useMemo, useState } from 'react';
import type { GameData, GameEvent, GameMap, GameMode, HideoutStation, ItemData, ItemRef, MapData, MapPlan, Task, Trader } from '../data/types.ts';
import { loadGameData, loadItemData, loadMapData } from '../data/load.ts';
import { eventsByTask, localDay, runningEvents } from '../domain/events.ts';
import { builtLevel, missingSkills, stationState, type StationState } from '../domain/hideout.ts';
import { combineNeeds, hideoutNeeds, isCurrency, questNeeds, type ItemNeed } from '../domain/items.ts';
import {
  completedByTier,
  computeTaskStates,
  isChosenAway,
  isForFaction,
  marksWithPrerequisites,
  sortTasks,
  tierKey,
  type QuestProgress,
  type TaskMark,
  type TaskState,
  type TaskStatus,
} from '../domain/quests.ts';
import { goalChain, goalPlan, mapWorth, type GoalPlan, type MapWorth } from '../domain/plan.ts';
import { bringList, objectiveOn, questsOnMap, type QuestOnMap } from '../map/quests.ts';
import { emptyProfile, type Profile } from '../state/profile.ts';

/** An objective applies to a map when it names it, or names none and the quest is on that map. */
export { objectiveOn };

export interface Bundle {
  mode: GameMode;
  data: GameData;
  maps: MapData;
  /** Why maps.json could not be read: the maps then have no pictures, the rest works. */
  mapsError?: string;
  plans: Map<string, MapPlan>;
  /** Where items are found, crafts and trades (items.json): empty when it could not be read. */
  itemInfo: ItemData;
}

const NO_MAPS: MapData = { fetchedAt: '', source: 'wiki', plans: [], pictures: {}, pins: {} } as unknown as MapData;
const NO_ITEMS: ItemData = { fetchedAt: '', source: 'wiki', items: {}, found: {}, crafts: [], barters: [] };

const bundles = new Map<GameMode, Promise<Bundle>>();

export function loadBundle(mode: GameMode): Promise<Bundle> {
  let pending = bundles.get(mode);
  if (!pending) {
    pending = Promise.all([
      loadGameData(mode),
      loadMapData().then(
        (maps) => ({ maps, error: undefined }),
        (e: unknown) => ({ maps: NO_MAPS, error: e instanceof Error ? e.message : String(e) }),
      ),
      // Older builds have no items.json: the app then shows no places, crafts or trades.
      loadItemData().then(
        (items) => (Array.isArray(items?.crafts) && Array.isArray(items.barters) && items.found && items.items ? items : NO_ITEMS),
        () => NO_ITEMS,
      ),
    ]).then(([data, { maps, error }, itemInfo]) => ({ mode, data, maps, mapsError: error, plans: new Map(maps.plans.map((p) => [p.mapId, p])), itemInfo }));
    pending.catch(() => bundles.delete(mode));
    bundles.set(mode, pending);
  }
  return pending;
}

/** The snapshot of a mode. While another mode loads, the last one stays on screen. */
export function useBundle(mode: GameMode) {
  const [state, setState] = useState<{ bundle?: Bundle; error?: string; mode?: GameMode }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadBundle(mode).then(
      (bundle) => live && setState({ bundle, mode }),
      (e: unknown) => live && setState((s) => ({ ...s, error: e instanceof Error ? e.message : String(e), mode })),
    );
    return () => {
      live = false;
    };
  }, [mode, attempt]);
  const error = state.mode === mode ? state.error : undefined;
  return { bundle: state.bundle, error, retry: () => setAttempt((a) => a + 1) };
}

/* ---------- The model ---------- */

export type StationStatus = 'ready' | 'items' | 'locked' | 'max';

/** What else a station's next level waits for, besides items. */
export type Blocker =
  | { kind: 'station'; stationId: string; level: number }
  | { kind: 'trader'; traderId: string; level: number }
  | { kind: 'skill'; name: string; level: number };

export interface StationInfo extends StationState {
  status: StationStatus;
  /** Items still to collect for the next level (not money). */
  missingItems: number;
  totalItems: number;
  blockers: Blocker[];
}

export interface MapInfo {
  map: GameMap;
  plan?: MapPlan;
  /** The active quests here (available, maybe available, or started), started ones first, with their places and pictures. */
  quests: QuestOnMap[];
  /** Objectives of those quests here that are not ticked. */
  open: number;
  bring: { item: ItemRef; count: number }[];
  /** Keys those quests need here. */
  keys: number;
  /** What a raid here is worth, and why (see domain/plan.ts): the maps are sorted by it. */
  worth: MapWorth;
}

export interface Model {
  b: Bundle;
  profile: Profile;
  tasks: Task[];
  task: Map<string, Task>;
  trader: Map<string, Trader>;
  map: Map<string, GameMap>;
  station: Map<string, HideoutStation>;
  states: Map<string, TaskState>;
  /** Quests the player has started that are not done, failed or ruled out by a choice. */
  started: Set<string>;
  counts: Record<TaskStatus | 'todo' | 'started', number>;
  unlocks: Map<string, string[]>;
  maps: MapInfo[];
  stations: StationInfo[];
  needsNext: ItemNeed[];
  needsAll: ItemNeed[];
  items: Map<string, ItemRef>;
  kappa: { done: number; total: number };
  lightkeeper: { done: number; total: number };
  hideoutLevels: { built: number; total: number };
  /** Events and the season that run today, per the wiki. */
  events: GameEvent[];
  taskEvents: Map<string, GameEvent[]>;
  /** Completed quests of a trader's loyalty tier, what the unlock counters count. */
  tierDone: (traderId: string, level: number) => number;
  traderName: (id: string) => string;
  mapName: (id: string | null | undefined) => string | undefined;
  taskName: (id: string) => string;
  stationName: (id: string) => string;
}

export const isActive = (s: TaskState | undefined) => s?.status === 'available' || s?.status === 'maybe';


/** An item by id: its reference in the snapshot or in items.json, or one named by the id. */
export const itemById = (m: Model, id: string): ItemRef => m.items.get(id) ?? { id, name: id };

/** The key an item need is counted under: found-in-raid items apart from the rest. */
export const needKey = (itemId: string, foundInRaid: boolean | undefined) => (foundInRaid ? `${itemId}:fir` : itemId);

/** Every item the data names: the snapshot's, then those only the crafts, trades and places name. */
function allItems({ data, itemInfo }: Bundle): Map<string, ItemRef> {
  const items = new Map<string, ItemRef>();
  const add = (item: ItemRef | undefined) => {
    if (item && !items.has(item.id)) items.set(item.id, item);
  };
  for (const t of data.tasks) {
    for (const o of t.objectives) {
      o.items?.forEach(add);
      add(o.markerItem);
    }
    for (const k of t.keys) k.keys.forEach(add);
    for (const r of t.rewards.items) add(r.item);
    for (const b of t.weaponBuilds ?? []) {
      add(b.weapon);
      for (const row of b.shopping) if ('item' in row) add(row.item);
    }
  }
  for (const s of data.hideout) for (const l of s.levels) for (const r of l.items) add(r.item);
  for (const m of data.maps) m.keys.forEach((k) => add(k));
  for (const item of Object.values(itemInfo.items)) add(item);
  return items;
}

const itemCache = new WeakMap<Bundle, Map<string, ItemRef>>();

export function useModel(b: Bundle | undefined, profile: Profile): Model | undefined {
  // The day matters for the events: it is read when the progress or the data changes.
  return useMemo(() => (b ? buildModel(b, profile, localDay()) : undefined), [b, profile]);
}

export function buildModel(b: Bundle, profile: Profile, today: string): Model {
  const { data } = b;
  const task = new Map(data.tasks.map((t) => [t.id, t]));
  const trader = new Map(data.traders.map((t) => [t.id, t]));
  const map = new Map(data.maps.map((m) => [m.id, m]));
  const station = new Map(data.hideout.map((s) => [s.id, s]));
  const tasks = sortTasks(
    data.tasks.filter((t) => isForFaction(t, profile.faction)),
    data.traders,
  );
  const progress: QuestProgress = { faction: profile.faction, level: profile.level, tasks: profile.tasks, traders: profile.traders, started: profile.started };
  const states = computeTaskStates(tasks, progress);

  const started = new Set<string>();
  const counts: Model['counts'] = { done: 0, failed: 0, available: 0, maybe: 0, locked: 0, todo: 0, started: 0 };
  for (const t of tasks) {
    const s = states.get(t.id)!;
    counts[s.status] += 1;
    if (isActive(s)) counts.todo += 1;
    if (profile.started[t.id] && s.status !== 'done' && s.status !== 'failed' && !isChosenAway(s)) started.add(t.id);
  }
  counts.started = started.size;

  const unlocks = new Map<string, string[]>();
  for (const t of tasks) {
    for (const r of t.requires) {
      const list = unlocks.get(r.taskId) ?? [];
      list.push(t.id);
      unlocks.set(r.taskId, list);
    }
  }

  // A started quest is on the maps even if the app thinks it locked (a level not updated yet): the player is on it.
  const active = tasks.filter((t) => (isActive(states.get(t.id)) || started.has(t.id)) && !isChosenAway(states.get(t.id)));
  const kappa = new Set(goalChain(tasks, (t) => t.kappa).map((t) => t.id));
  const opens = (id: string) => (unlocks.get(id) ?? []).filter((u) => !profile.tasks[u]).length;
  const maps: MapInfo[] = data.maps
    .map((m) => {
      const quests = questsOnMap(active, m.id, b.maps).sort((a, c) => Number(started.has(c.task.id)) - Number(started.has(a.task.id)));
      let open = 0;
      const keys = new Set<string>();
      for (const q of quests) {
        q.task.objectives.forEach((o, i) => {
          if (!o.optional && objectiveOn(q.task, i, m.id) && !profile.objectives[o.id]) open += 1;
        });
        for (const g of q.task.keys) if (!g.mapId || g.mapId === m.id) g.keys.forEach((k) => keys.add(k.id));
      }
      const worth = mapWorth(quests.map((q) => ({ started: started.has(q.task.id), kappa: kappa.has(q.task.id), opens: opens(q.task.id) })));
      return { map: m, plan: b.plans.get(m.id), quests, open, bring: bringList(quests, m.id), keys: keys.size, worth };
    })
    // Fewer keys to find breaks a tie: the raid needs less to prepare.
    .sort((a, c) => c.worth.score - a.worth.score || c.open - a.open || a.keys - c.keys || c.quests.length - a.quests.length);

  const levels = profile.hideout;
  const stations: StationInfo[] = data.hideout.map((s) => {
    const st = stationState(s, data.hideout, levels);
    if (!st.next) return { ...st, status: 'max', missingItems: 0, totalItems: 0, blockers: [] };
    const blockers: Blocker[] = st.missing.map((m) => ({ kind: 'station', stationId: m.stationId, level: m.level }));
    for (const r of st.next.traders) {
      if ((profile.traders[r.traderId] ?? 1) < r.level) blockers.push({ kind: 'trader', traderId: r.traderId, level: r.level });
    }
    for (const r of missingSkills(st.next.skills, profile.skills)) blockers.push({ kind: 'skill', name: r.name, level: r.level });
    let missingItems = 0;
    let totalItems = 0;
    for (const r of st.next.items) {
      if (isCurrency(r.item)) continue;
      totalItems += r.count;
      missingItems += Math.max(0, r.count - (profile.items[needKey(r.item.id, r.foundInRaid)] ?? 0));
    }
    const status: StationStatus = blockers.length ? 'locked' : missingItems ? 'items' : 'ready';
    return { ...st, status, missingItems, totalItems, blockers };
  });

  const needsNext = combineNeeds(questNeeds(tasks, states, 'available'), hideoutNeeds(data.hideout, levels, 'next'));
  const needsAll = combineNeeds(questNeeds(tasks, states, 'remaining'), hideoutNeeds(data.hideout, levels, 'all'));

  let items = itemCache.get(b);
  if (!items) itemCache.set(b, (items = allItems(b)));

  const share = (pick: (t: Task) => boolean) => {
    const list = tasks.filter(pick);
    return { done: list.filter((t) => profile.tasks[t.id] === 'done').length, total: list.length };
  };
  let built = 0;
  let total = 0;
  for (const s of data.hideout) {
    built += builtLevel(s, levels);
    total += s.levels.length;
  }

  const events = runningEvents(data.events ?? [], today);
  const tiers = completedByTier(tasks, profile.tasks);
  const tierDone = (traderId: string, level: number) => tiers.get(tierKey(traderId, level)) ?? 0;

  return {
    b,
    profile,
    tasks,
    task,
    trader,
    map,
    station,
    states,
    started,
    counts,
    unlocks,
    maps,
    stations,
    needsNext,
    needsAll,
    items,
    kappa: share((t) => t.kappa),
    lightkeeper: share((t) => t.lightkeeper),
    hideoutLevels: { built, total },
    events,
    taskEvents: eventsByTask(events),
    tierDone,
    traderName: (id) => trader.get(id)?.name ?? id,
    mapName: (id) => (id ? (map.get(id)?.name ?? id) : undefined),
    taskName: (id) => task.get(id)?.name ?? id,
    stationName: (id) => station.get(id)?.name ?? id,
  };
}

/* ---------- Long goals ---------- */

export const GOALS = ['kappa', 'lightkeeper'] as const;
export type Goal = (typeof GOALS)[number];
export const isGoal = (value: unknown): value is Goal => GOALS.includes(value as Goal);
const goalPick: Record<Goal, (task: Task) => boolean> = { kappa: (t) => t.kappa, lightkeeper: (t) => t.lightkeeper };

/** What Kappa or Lightkeeper still needs: the quests, level, loyalty levels and items (see domain/plan.ts). */
export const planFor = (m: Model, goal: Goal): GoalPlan => goalPlan(m.tasks, goalPick[goal], m.profile.tasks, m.states, m.profile, m.b.data.traders);

/* ---------- Keep or sell ---------- */

export interface KeepUse {
  kind: 'quest' | 'hideout' | 'key';
  /** The quest's or the station's id. */
  id: string;
  label: string;
  /** For quests: the trader, and whether the quest is still locked. */
  traderId?: string;
  locked?: boolean;
  count: number;
  fir: boolean;
}

/** What the player still needs an item for: remaining quests (hand over, plant, mark, keys) and hideout levels. */
export function keepInfo(m: Model, itemId: string): { uses: KeepUse[]; total: number; fir: number } {
  const uses: KeepUse[] = [];
  for (const t of m.tasks) {
    const s = m.states.get(t.id);
    if (!s || s.status === 'done' || s.status === 'failed' || isChosenAway(s)) continue;
    let count = 0;
    let fir = false;
    for (const o of t.objectives) {
      if (o.optional) continue;
      const hand = (o.type === 'giveItem' || o.type === 'plantItem') && o.items?.some((i) => i.id === itemId);
      const mark = o.type === 'mark' && o.markerItem?.id === itemId;
      if (hand) {
        count += o.count ?? 1;
        fir ||= o.foundInRaid === true;
      } else if (mark) count += 1;
    }
    const locked = s.status === 'locked';
    if (count) uses.push({ kind: 'quest', id: t.id, label: t.name, traderId: t.traderId, locked, count, fir });
    else if (t.keys.some((g) => g.keys.some((k) => k.id === itemId)))
      uses.push({ kind: 'key', id: t.id, label: t.name, traderId: t.traderId, locked, count: 1, fir: false });
  }
  for (const s of m.b.data.hideout) {
    const built = builtLevel(s, m.profile.hideout);
    for (const l of s.levels) {
      if (l.level <= built) continue;
      for (const r of l.items) {
        if (r.item.id === itemId) uses.push({ kind: 'hideout', id: s.id, label: `${s.name} ${l.level}`, count: r.count, fir: r.foundInRaid === true });
      }
    }
  }
  const total = uses.filter((u) => u.kind !== 'key').reduce((n, u) => n + u.count, 0);
  const fir = uses.filter((u) => u.fir).reduce((n, u) => n + u.count, 0);
  return { uses, total, fir };
}

/* ---------- Marking progress ---------- */

/** The marks that set a quest done together with every quest it needs before it. */
export const chainMarks = (m: Model, taskId: string, marks: Record<string, TaskMark>) => marksWithPrerequisites(taskId, m.tasks, marks);

/* ---------- The example profile ---------- */

/**
 * A believable mid-wipe profile, made from the real data: quests become done in the order they
 * open, until about a third is done; the main traders at loyalty level 2; a part-built hideout.
 */
export function demoProfile(data: GameData): Profile {
  const p: Profile = {
    ...emptyProfile(),
    faction: 'usec',
    level: 24,
    source: 'demo',
    traders: { prapor: 2, therapist: 2, skier: 2, peacekeeper: 2, mechanic: 2, ragman: 2, jaeger: 2 },
    story: {
      goal: 'savior',
      choices: { case: 'give' },
      checks: { 'ch:tour': true, 'ch:falling-skies': true, 'ev:item-1156': true, 'ev:kozlov-tape': true },
    },
    hideout: {
      generator: 1,
      heating: 2,
      illumination: 2,
      lavatory: 2,
      medstation: 1,
      'nutrition-unit': 1,
      security: 2,
      stash: 1,
      vents: 1,
      'water-collector': 1,
      workbench: 2,
      'rest-space': 2,
      'intelligence-center': 1,
      'shooting-range': 1,
      'weapon-rack': 1,
      'defective-wall': 6,
    },
  };
  // Only stations the snapshot has, at levels it has.
  const stations = new Map(data.hideout.map((s) => [s.id, s.levels.length]));
  p.hideout = Object.fromEntries(Object.entries(p.hideout).filter(([id, level]) => (stations.get(id) ?? 0) >= level));
  p.traders = Object.fromEntries(Object.entries(p.traders).filter(([id]) => data.traders.some((t) => t.id === id)));
  const tasks = data.tasks.filter((t) => isForFaction(t, p.faction));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const depth = new Map<string, number>();
  const depthOf = (t: Task, seen = new Set<string>()): number => {
    const known = depth.get(t.id);
    if (known !== undefined) return known;
    if (seen.has(t.id)) return 0;
    seen.add(t.id);
    let d = 0;
    for (const r of t.requires) {
      const pre = byId.get(r.taskId);
      if (pre) d = Math.max(d, depthOf(pre, seen) + 1);
    }
    depth.set(t.id, d);
    return d;
  };
  tasks.forEach((t) => depthOf(t));
  const target = Math.round(tasks.length * 0.34);
  let done = 0;
  for (let pass = 0; pass < 40 && done < target; pass++) {
    const states = computeTaskStates(tasks, { faction: p.faction, level: p.level, tasks: p.tasks, traders: p.traders });
    const open = tasks
      .filter((t) => states.get(t.id)?.status === 'available' && !t.exclusive?.length && !(t.tier && t.tier > 2))
      .sort((a, c) => depth.get(a.id)! - depth.get(c.id)! || a.minLevel - c.minLevel || a.name.localeCompare(c.name));
    if (!open.length) break;
    const take = open.slice(0, Math.max(1, Math.ceil(open.length * 0.6)));
    for (const t of take) {
      if (done >= target) break;
      p.tasks[t.id] = 'done';
      done += 1;
    }
  }
  // Some items for the next hideout levels are already collected, and a few objectives ticked.
  const needs = hideoutNeeds(data.hideout, p.hideout, 'next').filter((n) => !isCurrency(n.item));
  needs.forEach((n, i) => {
    if (i % 3 === 0) p.items[n.key] = n.count;
    else if (i % 3 === 1) p.items[n.key] = Math.floor(n.count / 2);
  });
  const states = computeTaskStates(tasks, { faction: p.faction, level: p.level, tasks: p.tasks, traders: p.traders });
  let ticked = 0;
  for (const t of tasks) {
    if (ticked > 6) break;
    if (states.get(t.id)?.status === 'available' && t.objectives.length > 1) {
      p.objectives[t.objectives[0].id] = true;
      ticked += 1;
    }
  }
  return p;
}

/* ---------- Search ---------- */

/** Text folded for searching: lower case, no accents (å, ä and ö stay), words split by spaces. */
export function fold(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
    .replace(/[^a-z0-9åäö]+/g, ' ')
    .trim();
}
