/**
 * Planning ahead: what a long goal (Kappa, Lightkeeper) still needs, and how much a raid on a map
 * is worth. Pure functions on the data and the progress; the model and the pages word them.
 */
import type { Task, Trader } from '../data/types.ts';
import { questNeeds, type ItemNeed } from './items.ts';
import type { TaskMark, TaskState } from './quests.ts';

/**
 * Every quest a goal needs: the quests `pick` takes and the quests they need done first (a
 * requirement that the other quest is complete), prerequisites before the quests that need them.
 */
export function goalChain(tasks: Task[], pick: (task: Task) => boolean): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out: Task[] = [];
  const seen = new Set<string>();
  const visit = (task: Task) => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    for (const req of task.requires) {
      const before = req.status.includes('complete') ? byId.get(req.taskId) : undefined;
      if (before) visit(before);
    }
    out.push(task);
  };
  tasks.filter(pick).forEach(visit);
  return out;
}

export interface GoalPlan {
  /** The quests the goal needs, prerequisites first. */
  chain: Task[];
  /** Those not done yet (a failed one too: the goal still needs it). */
  left: Task[];
  done: number;
  /**
   * The level the quests left need: a quest's own level, or the level a loyalty level they need
   * asks for (Ragman LL4 needs level 42) when the player does not have that loyalty level yet.
   */
  level?: { need: number; taskId: string; trader?: { id: string; level: number } };
  /** The loyalty levels (above 1) the quests left need, per trader, highest first by trader order. */
  traders: { traderId: string; need: number; taskId: string }[];
  /** Trader requirements the app does not track (Fence's reputation), the highest per trader and kind. */
  unchecked: { traderId: string; type: string; value: number; taskId: string }[];
  /** Conditions the wiki words as text (a story chapter), once each. */
  notes: { text: string; taskId: string }[];
  /** Items to hand over or plant for the quests left. */
  items: ItemNeed[];
}

export function goalPlan(
  tasks: Task[],
  pick: (task: Task) => boolean,
  marks: Record<string, TaskMark>,
  states: Map<string, TaskState>,
  progress: { traders: Record<string, number> },
  traders: readonly Trader[],
): GoalPlan {
  const chain = goalChain(tasks, pick);
  const left = chain.filter((t) => marks[t.id] !== 'done');
  const playerLevel = (traderId: string, level: number) =>
    traders.find((t) => t.id === traderId)?.levels.find((l) => l.level === level)?.playerLevel ?? 0;

  let level: GoalPlan['level'];
  const raise = (need: number, taskId: string, trader?: { id: string; level: number }) => {
    // A quest's own level is the plainer reason, so it wins a tie.
    if (need > (level?.need ?? 1) || (need > 1 && need === level?.need && !trader && level.trader)) level = trader ? { need, taskId, trader } : { need, taskId };
  };
  const loyalty = new Map<string, { need: number; taskId: string }>();
  const unchecked = new Map<string, GoalPlan['unchecked'][number]>();
  const notes = new Map<string, string>();
  for (const task of left) {
    raise(task.minLevel, task.id);
    for (const req of task.traderRequirements) {
      if (req.type === 'level') {
        if (req.value < 2) continue;
        if (req.value > (loyalty.get(req.traderId)?.need ?? 1)) loyalty.set(req.traderId, { need: req.value, taskId: task.id });
        if ((progress.traders[req.traderId] ?? 1) < req.value) raise(playerLevel(req.traderId, req.value), task.id, { id: req.traderId, level: req.value });
      } else {
        const key = `${req.traderId}\u0000${req.type}`;
        if (req.value > (unchecked.get(key)?.value ?? -Infinity)) unchecked.set(key, { traderId: req.traderId, type: req.type, value: req.value, taskId: task.id });
      }
    }
    for (const note of task.notes ?? []) if (note.kind === 'text' && !notes.has(note.text)) notes.set(note.text, task.id);
  }
  const order = new Map(traders.map((t, i) => [t.id, i]));
  const byTrader = (a: { traderId: string }, b: { traderId: string }) => (order.get(a.traderId) ?? 99) - (order.get(b.traderId) ?? 99);
  return {
    chain,
    left,
    done: chain.length - left.length,
    level,
    traders: [...loyalty].map(([traderId, v]) => ({ traderId, ...v })).sort(byTrader),
    unchecked: [...unchecked.values()].sort(byTrader),
    notes: [...notes].map(([text, taskId]) => ({ text, taskId })),
    items: questNeeds(left, states, 'remaining'),
  };
}

/* ---------- How much a raid on a map is worth ---------- */

/** What makes an active quest on a map worth more than another. */
export interface QuestWorth {
  /** The player has started it. */
  started: boolean;
  /** Kappa needs it (it, or a quest that needs it done first, counts for Kappa). */
  kappa: boolean;
  /** Quests not done yet that need it done first. */
  opens: number;
}

/**
 * The weights: every quest counts 1, a started quest 2 more (what the player works on comes
 * first), a quest Kappa needs 1 more, and each quest it opens half a point, up to 4 of them.
 */
export const WORTH = { quest: 1, started: 2, kappa: 1, opens: 0.5, maxOpens: 4 } as const;

export const questWorth = (q: QuestWorth) =>
  WORTH.quest + (q.started ? WORTH.started : 0) + (q.kappa ? WORTH.kappa : 0) + WORTH.opens * Math.min(q.opens, WORTH.maxOpens);

/** Why a map is suggested: counts the overview shows, and the score they add up to. */
export interface MapWorth {
  score: number;
  started: number;
  kappa: number;
  /** Quests that open when the quests here are done. */
  opens: number;
}

export function mapWorth(quests: QuestWorth[]): MapWorth {
  let score = 0;
  let started = 0;
  let kappa = 0;
  let opens = 0;
  for (const q of quests) {
    score += questWorth(q);
    if (q.started) started += 1;
    if (q.kappa) kappa += 1;
    opens += q.opens;
  }
  return { score, started, kappa, opens };
}
