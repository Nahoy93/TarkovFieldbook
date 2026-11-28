import type { Faction, Task, Trader } from '../data/types.ts';

export type TaskMark = 'done' | 'failed';
export type TaskStatus = 'done' | 'failed' | 'available' | 'locked';

export interface QuestProgress {
  faction: Faction | null;
  level: number;
  tasks: Record<string, TaskMark>;
}

export type LockReason = { kind: 'level'; level: number } | { kind: 'task'; taskId: string; status: string[] };

export interface TaskState {
  status: TaskStatus;
  /** Why a quest is locked. Empty for every other status. */
  reasons: LockReason[];
}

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
 * - "active": the other quest has been started. Starting is not tracked, so an available
 *   (or done) quest counts as started.
 * Requirements on quests that are not in the data are ignored.
 */
export function computeTaskStates(tasks: Task[], progress: QuestProgress): Map<string, TaskState> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const states = new Map<string, TaskState>();
  const visiting = new Set<string>();

  const requirementMet = (statuses: string[], prerequisite: Task): boolean => {
    const mark = progress.tasks[prerequisite.id];
    return statuses.some((status) => {
      if (status === 'complete') return mark === 'done';
      if (status === 'failed') return mark === 'failed';
      if (status === 'active') return mark === 'done' || (!mark && stateOf(prerequisite).status === 'available');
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
    if (progress.level < task.minLevel) reasons.push({ kind: 'level', level: task.minLevel });
    for (const req of task.requires) {
      const prerequisite = byId.get(req.taskId);
      if (prerequisite && !requirementMet(req.status, prerequisite)) {
        reasons.push({ kind: 'task', taskId: req.taskId, status: req.status });
      }
    }

    visiting.delete(task.id);
    const state: TaskState = { status: reasons.length ? 'locked' : 'available', reasons };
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

export interface KappaProgress {
  done: number;
  total: number;
}

export function kappaProgress(tasks: Task[], progress: QuestProgress): KappaProgress {
  const kappa = tasks.filter((t) => t.kappa && isForFaction(t, progress.faction));
  return { done: kappa.filter((t) => progress.tasks[t.id] === 'done').length, total: kappa.length };
}
