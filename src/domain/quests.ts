import type { Faction, ProgressRequirement, Task, TraderRequirement, Trader, WikiNote } from '../data/types.ts';

export type TaskMark = 'done' | 'failed';
/**
 * 'maybe': everything the data can check is met, but the quest also waits for something it cannot
 * check: a trader dialogue, an unlock counter the wiki does not explain, a previous quest that is
 * only named on the wiki, or a condition the wiki words as text (a story chapter, Scav karma).
 */
export type TaskStatus = 'done' | 'failed' | 'available' | 'maybe' | 'locked';

export interface QuestProgress {
  faction: Faction | null;
  level: number;
  tasks: Record<string, TaskMark>;
  /** Loyalty level per trader id; a missing trader is at level 1. */
  traders?: Record<string, number>;
  /** Quests the player has started. */
  started?: Record<string, true>;
}

export type LockReason =
  | { kind: 'level'; level: number }
  | { kind: 'task'; taskId: string; status: string[] }
  | { kind: 'trader'; traderId: string; level: number }
  /** An unlock counter the wiki explains: `needed` completed quests of the trader's loyalty tier, `done` so far. */
  | { kind: 'tier'; traderId: string; level: number; needed: number; done: number }
  /** One of these quests must be done first (from the wiki). */
  | { kind: 'anyTask'; taskIds: string[] }
  | { kind: 'progress'; type: string }
  /** A previous quest the wiki names that the data does not have, or another condition the wiki words as text. */
  | { kind: 'note'; text: string }
  /** A choice was made: these quests, of which only one can be done, are done. The quest stays locked. */
  | { kind: 'chosen'; taskIds: string[] };

export interface TaskState {
  status: TaskStatus;
  /** Why a quest is locked, or for 'maybe' what it also waits for. Empty for every other status. */
  reasons: LockReason[];
}

const compare = (actual: number, method: string, wanted: number) => {
  if (method === '>') return actual > wanted;
  if (method === '<=') return actual <= wanted;
  if (method === '<') return actual < wanted;
  if (method === '=' || method === '==') return actual === wanted;
  return actual >= wanted;
};

/** Whether a trader requirement is met. Only loyalty levels are tracked; other kinds count as met. */
export function traderRequirementMet(req: TraderRequirement, traders: Record<string, number> = {}): boolean {
  if (req.type !== 'level') return true;
  return compare(traders[req.traderId] ?? 1, req.compare, req.value);
}

export const tierKey = (traderId: string, level: number) => `${traderId}\u0000${level}`;

/** Completed quests per trader and loyalty tier (from the wiki), what the patch 1.1 unlock counters count. */
export function completedByTier(tasks: Task[], marks: Record<string, TaskMark>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (task.tier === undefined || marks[task.id] !== 'done') continue;
    const key = tierKey(task.traderId, task.tier);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Whether the data can check a progress requirement: a counter the wiki explains. */
export const checkable = (req: ProgressRequirement): req is ProgressRequirement & { tier: { traderId: string; level: number }; value: number } =>
  req.type === 'globalVariable' && req.tier !== undefined && typeof req.value === 'number';

/**
 * A wiki note on previous quests: 'met', 'unmet', or 'unknown' when it names quests the data does
 * not have and none of the known ones is done. Other notes are no previous quests (undefined).
 */
export function previousNote(note: WikiNote, marks: Record<string, TaskMark>): 'met' | 'unmet' | 'unknown' | undefined {
  if (note.kind === 'previous') return 'unknown';
  if (note.kind !== 'previousAny') return undefined;
  const known = note.taskIds ?? [];
  if (known.some((id) => marks[id] === 'done')) return 'met';
  return known.length === (note.quests?.length ?? 0) ? 'unmet' : 'unknown';
}

/** A quest that can no longer be done: another quest of the same choice is done. */
export const isChosenAway = (state: TaskState | undefined) => !!state?.reasons.some((r) => r.kind === 'chosen');

/** Quests for the other faction are hidden. Without a chosen faction, all quests are shown. */
export function isForFaction(task: Task, faction: Faction | null): boolean {
  return task.faction === 'any' || faction === null || task.faction === faction;
}

/**
 * Works out which quests are done, failed, available or locked.
 *
 * A requirement lists the statuses of another quest that unlock this one:
 * - "complete": the other quest is marked done
 * - "failed": the other quest is marked failed
 * - "active": the other quest has been started. A player need not mark quests started, so an
 *   available (or done) quest counts as started too.
 * Requirements on quests that are not in the data are ignored.
 */
export function computeTaskStates(tasks: Task[], progress: QuestProgress): Map<string, TaskState> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const states = new Map<string, TaskState>();
  const visiting = new Set<string>();
  const tiers = completedByTier(tasks, progress.tasks);

  const requirementMet = (statuses: string[], prerequisite: Task): boolean => {
    const mark = progress.tasks[prerequisite.id];
    return statuses.some((status) => {
      if (status === 'complete') return mark === 'done';
      if (status === 'failed') return mark === 'failed';
      if (status === 'active') return mark === 'done' || (!mark && (!!progress.started?.[prerequisite.id] || stateOf(prerequisite).status === 'available'));
      return false;
    });
  };

  const stateOf = (task: Task): TaskState => {
    const known = states.get(task.id);
    if (known) return known;
    const mark = progress.tasks[task.id];
    if (mark) {
      const state: TaskState = { status: mark, reasons: [] };
      states.set(task.id, state);
      return state;
    }
    // A requirement cycle in the data must not recurse forever.
    if (visiting.has(task.id)) return { status: 'locked', reasons: [] };
    visiting.add(task.id);

    const reasons: LockReason[] = [];
    const chosen = (task.exclusive ?? []).filter((id) => progress.tasks[id] === 'done');
    if (chosen.length) reasons.push({ kind: 'chosen', taskIds: chosen });
    if (progress.level < task.minLevel) reasons.push({ kind: 'level', level: task.minLevel });
    for (const req of task.requires) {
      const prerequisite = byId.get(req.taskId);
      if (prerequisite && !requirementMet(req.status, prerequisite)) {
        reasons.push({ kind: 'task', taskId: req.taskId, status: req.status });
      }
    }
    for (const req of task.traderRequirements) {
      if (!traderRequirementMet(req, progress.traders)) reasons.push({ kind: 'trader', traderId: req.traderId, level: req.value });
    }
    for (const req of task.progress ?? []) {
      if (!checkable(req)) continue;
      const done = tiers.get(tierKey(req.tier.traderId, req.tier.level)) ?? 0;
      if (!compare(done, req.compare ?? '>=', req.value)) reasons.push({ kind: 'tier', ...req.tier, needed: req.value, done });
    }
    const unchecked: LockReason[] = (task.progress ?? []).filter((p) => !checkable(p)).map((p) => ({ kind: 'progress', type: p.type }));
    // A game edition is no reason for 'maybe': players know theirs.
    for (const note of task.notes ?? []) {
      const result = previousNote(note, progress.tasks);
      if (result === 'unmet') reasons.push({ kind: 'anyTask', taskIds: note.taskIds ?? [] });
      if (result === 'unknown' || note.kind === 'text') unchecked.push({ kind: 'note', text: note.text });
    }

    visiting.delete(task.id);
    let state: TaskState = { status: reasons.length ? 'locked' : 'available', reasons };
    if (!reasons.length && unchecked.length) state = { status: 'maybe', reasons: unchecked };
    states.set(task.id, state);
    return state;
  };

  for (const task of tasks) stateOf(task);
  return states;
}

/**
 * Marks for a quest and everything that must have happened before it, for players who
 * start using the app in the middle of a wipe. Existing marks are kept.
 */
export function marksWithPrerequisites(
  taskId: string,
  tasks: Task[],
  current: Record<string, TaskMark>,
): Record<string, TaskMark> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const changes: Record<string, TaskMark> = {};
  const seen = new Set<string>();

  const mark = (id: string, value: TaskMark) => {
    if (!current[id] && !changes[id]) changes[id] = value;
  };
  const walk = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const task = byId.get(id);
    if (!task) return;
    for (const req of task.requires) {
      if (!byId.has(req.taskId)) continue;
      if (req.status.includes('complete')) mark(req.taskId, 'done');
      else if (req.status.includes('failed')) mark(req.taskId, 'failed');
      walk(req.taskId);
    }
  };

  mark(taskId, 'done');
  walk(taskId);
  return changes;
}

/** Sorts by trader (in the order of the trader list), then required level, then name. */
export function sortTasks(tasks: Task[], traders: Trader[]): Task[] {
  const order = new Map(traders.map((t, i) => [t.id, i]));
  return [...tasks].sort(
    (a, b) =>
      (order.get(a.traderId) ?? 99) - (order.get(b.traderId) ?? 99) ||
      a.minLevel - b.minLevel ||
      a.name.localeCompare(b.name, 'en'),
  );
}

/** The orders the quest list can be sorted in. 'trader' is the default: trader, then level, then name. */
export const QUEST_SORTS = ['trader', 'name', 'nameDesc', 'level', 'levelDesc', 'map', 'xp'] as const;
export type QuestSort = (typeof QUEST_SORTS)[number];

export const isQuestSort = (value: unknown): value is QuestSort => QUEST_SORTS.includes(value as QuestSort);

const byName = (a: Task, b: Task) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' });

/**
 * Sorts quests that are already in the default order (sortTasks). The sort is stable, so equal quests keep that order.
 * mapName names a map id; quests for any map come last when sorted by map.
 */
export function sortQuests(tasks: Task[], by: QuestSort, mapName: (id: string | null) => string | undefined): Task[] {
  if (by === 'trader') return tasks;
  const map = (task: Task) => (task.mapId === null ? undefined : mapName(task.mapId));
  const compare: Record<Exclude<QuestSort, 'trader'>, (a: Task, b: Task) => number> = {
    name: byName,
    nameDesc: (a, b) => byName(b, a),
    level: (a, b) => a.minLevel - b.minLevel || byName(a, b),
    levelDesc: (a, b) => b.minLevel - a.minLevel || byName(a, b),
    map: (a, b) => {
      const ma = map(a);
      const mb = map(b);
      if (ma === undefined || mb === undefined) return (ma === undefined ? 1 : 0) - (mb === undefined ? 1 : 0) || byName(a, b);
      return ma.localeCompare(mb, 'en') || byName(a, b);
    },
    xp: (a, b) => b.rewards.xp - a.rewards.xp || byName(a, b),
  };
  return [...tasks].sort(compare[by]);
}

export interface KappaProgress {
  done: number;
  total: number;
}

export function kappaProgress(tasks: Task[], progress: QuestProgress): KappaProgress {
  const kappa = tasks.filter((t) => t.kappa && isForFaction(t, progress.faction));
  return { done: kappa.filter((t) => progress.tasks[t.id] === 'done').length, total: kappa.length };
}

/** Traders that some quest needs a higher loyalty level with, and how many levels each has. */
export function tradersWithLevels(traders: Trader[], tasks: Task[]): { trader: Trader; max: number }[] {
  const needed = new Map<string, number>();
  for (const task of tasks) {
    for (const req of task.traderRequirements) {
      if (req.type === 'level' && req.value > 1) needed.set(req.traderId, Math.max(needed.get(req.traderId) ?? 0, req.value));
    }
  }
  return traders
    .filter((trader) => needed.has(trader.id))
    .map((trader) => ({ trader, max: Math.max(trader.levels.length, needed.get(trader.id) ?? 1) }));
}
