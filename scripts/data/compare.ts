/**
 * The new data next to the published data (published.ts): counts that must not drop much, and what
 * changed in the quests, kept for 14 days in each snapshot (meta.changes) for the app to show.
 */
import type { ChangedQuest, DataChanges, GameData, ItemData, MapData, QuestChange, Task } from '../../src/data/types.ts';

/** A count may fall by this much (10 %) from one deploy to the next before the deploy stops. */
export const DROP_LIMIT = 0.1;
export const CHANGE_DAYS = 14;
/** Raise when a change to the build changes what questParts reads, so the next deploy does not list every quest. */
export const CHANGES_FORMAT = 1;

export type Counts = Record<string, number>;

const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);

/** What a snapshot must keep: quests, objectives, traders, the hideout, maps and extracts. Events end, so they are not counted. */
export function snapshotCounts(data: GameData): Counts {
  return {
    quests: data.tasks.length,
    objectives: sum(data.tasks, (t) => t.objectives.length),
    'items to hand over': sum(data.tasks, (t) => t.objectives.filter((o) => o.items?.length || o.itemText).length),
    traders: data.traders.length,
    stations: data.hideout.length,
    'hideout levels': sum(data.hideout, (s) => s.levels.length),
    maps: data.maps.length,
    extracts: sum(data.maps, (m) => m.extracts.length),
  };
}

/** What the maps must keep: the interactive maps, each one's markers, and the quests' pictures and pins. */
export function mapCounts(maps: MapData): Counts {
  const out: Counts = {
    'interactive maps': maps.plans.length,
    'quest pictures': sum(Object.values(maps.pictures), (list) => list.length),
    'quest pins': sum(Object.values(maps.pins), (list) => list.length),
  };
  for (const plan of maps.plans) out[`markers on ${plan.mapId}`] = plan.markers.length;
  return out;
}

/** What items.json must keep: the crafts, the trades and the items whose places are known. */
export function itemCounts(items: ItemData): Counts {
  return { crafts: items.crafts.length, 'barter trades': items.barters.length, 'items with places': Object.keys(items.found).length };
}

export interface Drop {
  file: string;
  what: string;
  before: number;
  after: number;
}

/** The counts that fell by more than `limit` (one that is gone counts as 0). */
export function findDrops(file: string, before: Counts, after: Counts, limit = DROP_LIMIT): Drop[] {
  return Object.entries(before)
    .filter(([what, n]) => n > 0 && (after[what] ?? 0) < n * (1 - limit))
    .map(([what, n]) => ({ file, what, before: n, after: after[what] ?? 0 }));
}

export const dropText = (d: Drop) => `${d.file}: ${d.what} ${d.before} → ${d.after} (−${Math.round((1 - d.after / d.before) * 100)} %)`;

/** The parts of a quest that a change is listed for. Kappa and Lightkeeper follow from other quests, so they are not. */
function questParts(t: Task): Record<QuestChange, string> {
  return {
    objectives: JSON.stringify(t.objectives.map((o) => [o.type, o.description, o.optional])),
    level: String(t.minLevel),
    requires: t.requires
      .map((r) => `${r.taskId}:${[...r.status].sort().join('/')}`)
      .sort()
      .join(','),
    loyalty: t.traderRequirements
      .map((r) => `${r.traderId}:${r.type}:${r.compare}:${r.value}`)
      .sort()
      .join(','),
    map: t.mapId ?? '',
    trader: t.traderId,
    name: t.name,
  };
}

const KINDS = Object.keys(questParts({ objectives: [], requires: [], traderRequirements: [] } as unknown as Task)) as QuestChange[];
const named = (t: { id: string; name: string }): ChangedQuest => ({ id: t.id, name: t.name });

/** New, changed and removed quests. Without `parts` (data made another way) only new and removed ones. */
export function questChanges(before: GameData, after: GameData, parts = true): Omit<DataChanges, 'date'> {
  const old = new Map(before.tasks.map((t) => [t.id, t]));
  const now = new Set(after.tasks.map((t) => t.id));
  const changed: ChangedQuest[] = [];
  if (parts) {
    for (const task of after.tasks) {
      const was = old.get(task.id);
      if (!was) continue;
      const [a, b] = [questParts(was), questParts(task)];
      const what = KINDS.filter((k) => a[k] !== b[k]);
      if (what.length) changed.push({ ...named(task), what });
    }
  }
  return {
    added: after.tasks.filter((t) => !old.has(t.id)).map(named),
    changed,
    removed: before.tasks.filter((t) => !now.has(t.id)).map(named),
  };
}

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const quests = (value: unknown): ChangedQuest[] =>
  Array.isArray(value)
    ? value.filter((q): q is ChangedQuest => isObject(q) && typeof q.id === 'string' && typeof q.name === 'string').map((q) => ({ ...named(q), ...(Array.isArray(q.what) ? { what: q.what.filter((w): w is QuestChange => KINDS.includes(w as QuestChange)) } : {}) }))
    : [];

/** The list of changes of a published snapshot, with anything malformed left out. */
export function readChanges(value: unknown): DataChanges[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((c): c is Obj => isObject(c) && typeof c.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.date))
    .map((c) => ({ date: c.date as string, added: quests(c.added), changed: quests(c.changed), removed: quests(c.removed) }));
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** One day's lists put together: a quest once per list; one removed and added back the same day is in neither. */
function joinDay(a: Omit<DataChanges, 'date'>, b: Omit<DataChanges, 'date'>): Omit<DataChanges, 'date'> {
  const byId = (lists: ChangedQuest[]) => {
    const out = new Map<string, ChangedQuest>();
    for (const q of lists) {
      const seen = out.get(q.id);
      const what = [...new Set([...(seen?.what ?? []), ...(q.what ?? [])])];
      out.set(q.id, { ...named(q), ...(what.length ? { what } : {}) });
    }
    return out;
  };
  const added = byId([...a.added, ...b.added]);
  const removed = byId([...a.removed, ...b.removed]);
  for (const id of [...added.keys()]) {
    if (removed.has(id)) {
      added.delete(id);
      removed.delete(id);
    }
  }
  const changed = [...byId([...a.changed, ...b.changed]).values()].filter((q) => !added.has(q.id) && !removed.has(q.id));
  return { added: [...added.values()], changed, removed: [...removed.values()] };
}

/** The changes of the last `keep` days, newest first, with today's added. */
export function rollChanges(previous: DataChanges[], today: Omit<DataChanges, 'date'>, date: string, keep = CHANGE_DAYS): DataChanges[] {
  const recent = previous.filter((c) => days(c.date, date) < keep && days(c.date, date) >= 0);
  const same = recent.find((c) => c.date === date);
  const day = joinDay(same ?? { added: [], changed: [], removed: [] }, today);
  const rest = recent.filter((c) => c.date !== date);
  const out = day.added.length || day.changed.length || day.removed.length ? [{ date, ...day }, ...rest] : rest;
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** A Markdown table of counts before and after, with the drops in bold (for the run's summary in GitHub Actions). */
export function countTable(file: string, before: Counts | undefined, after: Counts, drops: Drop[]): string {
  const rows = Object.keys({ ...before, ...after }).map((what) => {
    const bold = drops.some((d) => d.what === what) ? '**' : '';
    return `| ${what} | ${before?.[what] ?? '–'} | ${bold}${after[what] ?? 0}${bold} |`;
  });
  return [`#### ${file}`, '', '| | Published | New |', '| --- | ---: | ---: |', ...rows, ''].join('\n');
}
