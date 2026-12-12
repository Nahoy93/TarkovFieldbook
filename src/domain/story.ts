import type { TaskMark } from './quests.ts';
import { DECISIONS, ENDINGS, EVIDENCE, type EndingId, type StoryDecision } from '../data/story.ts';

/** The story progress saved per game mode. */
export interface StoryProgress {
  goal: EndingId | null;
  /** The option taken per decision id. */
  choices: Record<string, string>;
  /** Ticked boxes: `ch:<chapter>`, `ev:<evidence>`, `rq:<ending>:<requirement>`. */
  checks: Record<string, true>;
}

export const emptyStory = (): StoryProgress => ({ goal: null, choices: {}, checks: {} });

/**
 * The options taken: those the player marked, and for decisions made through quests (the BTR choice), the option whose
 * quest is marked done. A quest mark wins over a manual answer.
 */
export function effectiveChoices(
  story: StoryProgress,
  tasks: Record<string, TaskMark>,
  decisions: StoryDecision[] = DECISIONS,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of decisions) {
    const byQuest = d.options.find((o) => o.quest && tasks[o.quest] === 'done');
    const manual = d.options.find((o) => o.id === story.choices[d.id]);
    const taken = byQuest ?? manual;
    if (taken) out[d.id] = taken.id;
  }
  return out;
}

/** A decision is asked only when the answer it follows was given, or not yet. */
export function isAsked(decision: StoryDecision, choices: Record<string, string>): boolean {
  if (!decision.after) return true;
  const before = choices[decision.after.decision];
  return before === undefined || before === decision.after.option;
}

/** The endings still open after the choices made. */
export function possibleEndings(choices: Record<string, string>, decisions: StoryDecision[] = DECISIONS): EndingId[] {
  let open: EndingId[] = [...ENDINGS];
  for (const d of decisions) {
    if (!isAsked(d, choices)) continue;
    const option = d.options.find((o) => o.id === choices[d.id]);
    if (option) open = open.filter((e) => option.keeps.includes(e));
  }
  return open;
}

/**
 * What a decision means for the chosen ending:
 * - `ok`: the option taken keeps it (and is the preferred one, if any);
 * - `lost`: the option taken closes it;
 * - `must`: not answered yet, and an option would close it (a warning);
 * - `risk`: not answered yet, and the ending is at risk without the preferred option (a warning);
 * - `tip`: not answered yet, both keep it but one is better;
 * - `worse`: answered with the option that is not preferred, the ending still open;
 * - `free`: it does not matter for this ending;
 * - `skip`: the decision is not on this ending's way (it follows an answer this ending does not give).
 */
export type DecisionAdvice = 'ok' | 'lost' | 'must' | 'risk' | 'tip' | 'worse' | 'free' | 'skip';

export interface Advice {
  advice: DecisionAdvice;
  /** The option the ending needs or prefers. */
  pick?: string;
}

export function adviceFor(decision: StoryDecision, goal: EndingId, choices: Record<string, string>, decisions = DECISIONS): Advice {
  // Off the ending's way: the answer this decision follows closes the ending.
  if (decision.after) {
    const before = decisions.find((d) => d.id === decision.after?.decision);
    const needed = before?.options.find((o) => o.id === decision.after?.option);
    if (needed && !needed.keeps.includes(goal)) return { advice: 'skip' };
  }
  const keeping = decision.options.filter((o) => o.keeps.includes(goal));
  const strict = keeping.length < decision.options.length;
  const pick = strict ? keeping[0]?.id : decision.prefer?.[goal];
  const taken = choices[decision.id];
  if (taken !== undefined) {
    if (strict) return { advice: keeping.some((o) => o.id === taken) ? 'ok' : 'lost', pick };
    if (pick && taken !== pick) return { advice: 'worse', pick };
    return { advice: pick ? 'ok' : 'free', pick };
  }
  if (strict) return { advice: 'must', pick };
  if (pick) return { advice: decision.critical?.includes(goal) ? 'risk' : 'tip', pick };
  return { advice: 'free' };
}

/** Major evidence ticked off. */
export const evidenceCount = (checks: Record<string, true>) => EVIDENCE.filter((e) => checks[`ev:${e.id}`]).length;

/** The warnings still ahead for the goal, in story order. */
export function openWarnings(goal: EndingId, choices: Record<string, string>, decisions = DECISIONS) {
  return decisions
    .map((d) => ({ decision: d, ...adviceFor(d, goal, choices, decisions) }))
    .filter((a) => a.advice === 'must' || a.advice === 'risk');
}
