/**
 * The game's own quest ids, which it writes to its logs ("5936d90786f7742b1420ba5b" for Debut), each
 * with the wiki-based id of its quest ("debut"): reading the logs needs them (src/app/logs.ts).
 *
 * The wiki has no game ids for quests. The owner allowed one narrow exception to the wiki-only data
 * (13 Dec 2026): tarkov.dev's quest list, of which only each quest's id, name and wiki link are
 * used, nothing else. Its GraphQL API is asked first; when that is down (it was for months in 2026)
 * the static files tarkov.dev's own site reads (json.tarkov.dev) are read instead. The table made
 * once from tarkov.dev (src/state/legacy-ids.json) is the base, so nothing the logs know is lost
 * when tarkov.dev cannot be read or no longer lists a quest.
 */
import { GAME_ID } from '../../src/data/gameIds.ts';
import { questName, slug } from './build.ts';
import { HttpError } from './http.ts';
import { resolveTitle, type WikiBundle } from './wiki.ts';

export const GRAPHQL_URL = 'https://api.tarkov.dev/graphql';
export const JSON_BASE = 'https://json.tarkov.dev';
/** Both game modes, since a few quests have an id of their own in PvE. */
export const GAME_ID_QUERY =
  '{ regular: tasks(lang: en, gameMode: regular) { id name wikiLink } pve: tasks(lang: en, gameMode: pve) { id name wikiLink } }';

export interface GameTask {
  id: string;
  name?: string;
  wikiLink?: string;
}

/** public/data/game-ids.json. */
export interface GameIds {
  fetchedAt: string;
  /**
   * Where ids beyond the table from before came from: tarkov.dev now, the published file (tarkov.dev
   * could not be read), none ('table'), or made-up ids for the sample pages ('fixtures').
   */
  source: 'tarkov.dev' | 'published' | 'table' | 'fixtures';
  /** Game id → wiki id. */
  tasks: Record<string, string>;
}

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined);
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Tasks from a list or from an object keyed by id (tarkov.dev's files use both); `text` translates texts that are keys. */
export function gameTasks(value: unknown, text: (s: string) => string = (s) => s): GameTask[] {
  const records = Array.isArray(value)
    ? value
    : isObject(value)
      ? Object.entries(value).map(([id, record]) => (isObject(record) ? { id, ...record } : undefined))
      : [];
  const out: GameTask[] = [];
  for (const record of records) {
    if (!isObject(record)) continue;
    const id = str(record.id);
    if (!id || !GAME_ID.test(id)) continue;
    const name = str(record.name);
    const wikiLink = str(record.wikiLink);
    out.push({ id, ...(name ? { name: text(name) } : {}), ...(wikiLink ? { wikiLink: text(wikiLink) } : {}) });
  }
  return out;
}

const uniqueTasks = (tasks: GameTask[]) => [...new Map(tasks.map((t) => [t.id, t])).values()];

/** A language file (json.tarkov.dev's tasks_en) as one key → text map; nested sections are flattened. */
export function dictionaryOf(doc: unknown): Map<string, string> {
  const dictionary = new Map<string, string>();
  const walk = (value: unknown) => {
    if (!isObject(value)) return;
    for (const [key, v] of Object.entries(value)) {
      if (typeof v === 'string') dictionary.set(key, v);
      else walk(v);
    }
  };
  walk(doc);
  return dictionary;
}

/** The tasks of a json.tarkov.dev document: under data.tasks, under data, or the document itself. */
const taskRecords = (doc: unknown) => {
  const data = isObject(doc) && 'data' in doc ? doc.data : doc;
  return isObject(data) && 'tasks' in data ? data.tasks : data;
};

const graphqlErrors = (body: unknown) =>
  isObject(body) && Array.isArray(body.errors)
    ? body.errors.map((e) => (isObject(e) && typeof e.message === 'string' ? e.message : 'unknown error')).join('; ')
    : '';

export interface GameTaskReaders {
  post: (url: string, body: unknown) => Promise<unknown>;
  get: (url: string) => Promise<unknown>;
}

/** Static hosts differ on extensions: a file that is not found is asked for again with .json. */
async function getFile(get: GameTaskReaders['get'], url: string): Promise<unknown> {
  try {
    return await get(url);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return get(`${url}.json`);
    throw error;
  }
}

/** tarkov.dev's tasks in both game modes, and where they came from. Fails only when neither way gives any. */
export async function fetchGameTasks({ post, get }: GameTaskReaders): Promise<{ tasks: GameTask[]; from: string }> {
  const errors: string[] = [];
  try {
    const body = await post(GRAPHQL_URL, { query: GAME_ID_QUERY });
    const data = isObject(body) && isObject(body.data) ? body.data : {};
    const tasks = uniqueTasks([...gameTasks(data.regular), ...gameTasks(data.pve)]);
    if (tasks.length) return { tasks, from: GRAPHQL_URL };
    errors.push(`${GRAPHQL_URL}: ${graphqlErrors(body) || 'no tasks'}`);
  } catch (error) {
    errors.push(errorText(error));
  }
  try {
    const tasks: GameTask[] = [];
    for (const dir of ['regular', 'pve']) {
      const doc = await getFile(get, `${JSON_BASE}/${dir}/tasks`);
      // Names can be keys of the language file; wiki links are usually plain addresses.
      const dictionary = await getFile(get, `${JSON_BASE}/${dir}/tasks_en`).then(dictionaryOf, () => new Map<string, string>());
      tasks.push(...gameTasks(taskRecords(doc), (s) => dictionary.get(s) ?? s));
    }
    if (tasks.length) return { tasks: uniqueTasks(tasks), from: JSON_BASE };
    errors.push(`${JSON_BASE}: no tasks`);
  } catch (error) {
    errors.push(errorText(error));
  }
  throw new Error(errors.join('; '));
}

/** The page title a wiki link names ("…/wiki/Make_Amends_-_Security" is "Make Amends - Security"). */
export function linkTitle(link: string): string | undefined {
  const m = /\/wiki\/([^?#]+)/.exec(link);
  if (!m) return undefined;
  let title = m[1];
  try {
    title = decodeURIComponent(title);
  } catch {
    // Not encoded after all: use it as it is.
  }
  return title.replace(/_/g, ' ').trim() || undefined;
}

/**
 * The wiki id of the quest a page title is, or leads to through a redirect, when that quest is in
 * the snapshots (`ids`).
 */
export function questIdOf(wiki: WikiBundle | undefined, ids: Set<string>): (title: string) => string | undefined {
  return (title) => {
    const quest = wiki?.quests.get(resolveTitle(wiki.aliases, title));
    const id = slug(questName(quest?.title ?? title));
    return ids.has(id) ? id : undefined;
  };
}

/** Each game task with its wiki quest: by the page its wiki link names, else by its name. */
export function matchGameTasks(tasks: GameTask[], idOf: (title: string) => string | undefined): { ids: Record<string, string>; unmatched: GameTask[] } {
  const ids: Record<string, string> = {};
  const unmatched: GameTask[] = [];
  for (const task of tasks) {
    const title = task.wikiLink ? linkTitle(task.wikiLink) : undefined;
    const id = (title ? idOf(title) : undefined) ?? (task.name ? idOf(task.name) : undefined);
    if (id) ids[task.id] = id;
    else unmatched.push(task);
  }
  return { ids, unmatched };
}

/**
 * The table from before with new ids added. Where both give a game id another quest, the table from
 * before wins if its quest is in the snapshots (`ids`), and the new one if not (a renamed quest).
 */
export function mergeGameIds(base: Record<string, string>, found: Record<string, string>, ids: Set<string>): { tasks: Record<string, string>; conflicts: string[] } {
  const tasks = { ...base };
  const conflicts: string[] = [];
  for (const [gameId, id] of Object.entries(found)) {
    const before = tasks[gameId];
    if (before && before !== id && ids.has(before)) {
      conflicts.push(`${gameId}: ${before}, not ${id}`);
      continue;
    }
    tasks[gameId] = id;
  }
  return { tasks: Object.fromEntries(Object.entries(tasks).sort(([a], [b]) => a.localeCompare(b))), conflicts };
}

/** The quests no game id leads to: the logs cannot tick them. */
export function withoutGameId<T extends { id: string }>(tasks: T[], table: Record<string, string>): T[] {
  const known = new Set(Object.values(table));
  return [...new Map(tasks.filter((t) => !known.has(t.id)).map((t) => [t.id, t])).values()];
}

export interface GameIdRun {
  /** The quests of the snapshots. */
  quests: { id: string; name: string }[];
  /** The table made once from tarkov.dev (src/state/legacy-ids.json). */
  table: Record<string, string>;
  wiki?: WikiBundle;
  /** Reads tarkov.dev; without it (the sample pages) `tasks` stands for its answer. */
  readers?: GameTaskReaders;
  tasks?: GameTask[];
  /** The ids published before, kept when tarkov.dev no longer lists a quest or cannot be read. */
  published?: Record<string, string>;
  fetchedAt: string;
  log: (line: string) => void;
  warn: (title: string, text: string) => void;
}

const names = (tasks: { name?: string; id: string }[], max = 8) =>
  tasks
    .slice(0, max)
    .map((t) => t.name ?? t.id)
    .join(', ') + (tasks.length > max ? ` and ${tasks.length - max} more` : '');

/** The table for game-ids.json, and the quests of the snapshots it has no game id for. */
export async function buildGameIds(run: GameIdRun): Promise<{ ids: GameIds; missing: { id: string; name: string }[] }> {
  const { log, warn } = run;
  const ids = new Set(run.quests.map((q) => q.id));
  const idOf = questIdOf(run.wiki, ids);
  const kept = Object.fromEntries(Object.entries(run.published ?? {}).filter(([, id]) => ids.has(id)));
  let fresh: Record<string, string> = {};
  let source: GameIds['source'] = Object.keys(kept).length ? 'published' : 'table';
  let fetched = false;
  if (run.tasks) {
    fresh = matchGameTasks(run.tasks, idOf).ids;
    source = 'fixtures';
  } else if (run.readers) {
    try {
      const { tasks, from } = await fetchGameTasks(run.readers);
      const match = matchGameTasks(tasks, idOf);
      fresh = match.ids;
      source = 'tarkov.dev';
      fetched = true;
      log(`  tarkov.dev (${from}): ${tasks.length} quest ids, ${Object.keys(match.ids).length} for quests of the snapshots`);
      // Removed quests and Arena's are not in the snapshots, so a few are expected here.
      if (match.unmatched.length) log(`  ${match.unmatched.length} not on the wiki or not in the game now: ${names(match.unmatched)}`);
    } catch (error) {
      warn('tarkov.dev could not be read', `${errorText(error)}. The game ids from before are kept.`);
    }
  }
  const { tasks, conflicts } = mergeGameIds(run.table, { ...kept, ...fresh }, ids);
  if (fetched && conflicts.length) log(`  ${conflicts.length} game ids tarkov.dev gives another quest than the table does (the table's kept): ${conflicts.slice(0, 5).join('; ')}`);
  return { ids: { fetchedAt: run.fetchedAt, source, tasks }, missing: withoutGameId(run.quests, tasks) };
}

/** One line for the log: the quests the logs cannot tick, by name. */
export const missingText = (missing: { id: string; name: string }[]) => `${missing.length} quests have no game id, so the logs cannot tick them: ${names(missing, 30)}`;
