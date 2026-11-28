/**
 * Builds the game data snapshots the app reads: public/data/pvp.json and public/data/pve.json.
 *
 *   node scripts/fetch-data.ts                      fetch both modes from tarkov.dev
 *   node scripts/fetch-data.ts --mode pve           fetch one mode
 *   node scripts/fetch-data.ts --fixtures           build from the sample data in fixtures/raw (no network)
 *   node scripts/fetch-data.ts --if-missing         skip modes whose snapshot already exists
 *   node scripts/fetch-data.ts --fallback-fixtures  use the sample data if tarkov.dev cannot be reached
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { GameData, GameMode } from '../src/data/types.ts';
import { fixtureData } from './data/fixtures.ts';
import { HttpError, getJson } from './data/http.ts';
import {
  DATASETS,
  DATA_LANG,
  JSON_BASE,
  REQUIRED,
  adaptJsonApi,
  collection,
  datasetUrl,
  describeLayout,
  type Dataset,
} from './data/json-api.ts';
import { normalizeGameData } from './data/normalize.ts';
import { dictionaryOf, translateDocument } from './data/translate.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'data');
const MODES: GameMode[] = ['pvp', 'pve'];

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type Get = (url: string) => Promise<unknown>;

export interface FetchOptions {
  get?: Get;
  /** json.tarkov.dev, or a mirror (TARKOV_JSON_URL). */
  base?: string;
  log?: (line: string) => void;
  /** Also log the field layout of each file (on by default in CI), to check the adapter against live data. */
  layout?: boolean;
}

const jsonBase = () => (process.env.TARKOV_JSON_URL || JSON_BASE).replace(/\/+$/, '');

/** Returns the first address that exists. Static hosts differ on extensions, so each is also tried with .json. */
async function getFirst(get: Get, urls: string[]): Promise<unknown> {
  let notFound: unknown;
  for (const url of urls.flatMap((u) => [u, `${u}.json`])) {
    try {
      return await get(url);
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 404)) throw error;
      notFound ??= error;
    }
  }
  throw notFound;
}

/** A translation key left in a text field ("<id>" or "<id> Name"), i.e. a text that was not translated. */
const KEY_LIKE = /^[0-9a-f]{24}(?:\s+\w+)?$/i;
const TEXT_FIELDS = new Set(['name', 'shortName', 'description']);

export function untranslatedTexts(value: unknown): number {
  let count = 0;
  const walk = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (typeof node === 'object' && node !== null) {
      for (const [key, child] of Object.entries(node)) {
        if (typeof child === 'string') {
          if (TEXT_FIELDS.has(key) && KEY_LIKE.test(child)) count += 1;
        } else walk(child);
      }
    }
  };
  walk(value);
  return count;
}

const tally = (values: unknown[]) => {
  const counts: Record<string, number> = {};
  for (const value of values) {
    const key = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : value == null ? 'unset' : typeof value;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
};

/**
 * How quests are gated in the live file: which quests have no prerequisites, and what the
 * otherRequirements entries look like. Logged in CI only, to work out how to read them.
 */
function gatingReport(tasksDoc: unknown, tradersDoc: unknown): string[] {
  const tasks = collection(tasksDoc, ['tasks'], (r) => typeof r.name === 'string');
  const traders = new Map(collection(tradersDoc, [], (r) => typeof r.name === 'string').map((t) => [String(t.id), String(t.name)]));
  const ids = new Set(tasks.map((t) => String(t.id)));
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null) : []);
  const open = tasks.filter((t) => list(t.taskRequirements).length === 0);
  const others = tasks.flatMap((t) => list(t.otherRequirements));
  return [
    `quests without task prerequisites per trader: ${summary(tally(open.map((t) => traders.get(String(t.trader)) ?? t.trader)))}`,
    `  of those, with level > 1: ${open.filter((t) => Number(t.minPlayerLevel) > 1).length}, with otherRequirements: ${open.filter((t) => list(t.otherRequirements).length).length}`,
    `otherRequirements types: ${summary(tally(others.map((o) => o.type)))}; compare: ${summary(tally(others.map((o) => o.compareMethod)))}`,
    `  variableId is a task id: ${others.filter((o) => ids.has(String(o.variableId))).length} of ${others.length}; distinct variableIds: ${new Set(others.map((o) => o.variableId)).size}; values: ${summary(tally(others.map((o) => o.value)))}`,
  ];
}

/**
 * Where each otherRequirements variable id occurs anywhere in the documents (path patterns, with
 * record keys as * and list positions as []), plus its text if a language file has one. CI only:
 * this is to find out what raises the variables.
 */
function variableReport(docs: Partial<Record<Dataset, unknown>>, dicts: Partial<Record<Dataset, Map<string, string>>>): string[] {
  const tasks = collection(docs.tasks, ['tasks'], (r) => typeof r.name === 'string');
  const gated = new Map<string, { quests: number; values: number[]; traders: Set<string> }>();
  for (const task of tasks) {
    for (const o of Array.isArray(task.otherRequirements) ? task.otherRequirements : []) {
      const id = typeof o?.variableId === 'string' ? o.variableId : undefined;
      if (!id) continue;
      const entry = gated.get(id) ?? { quests: 0, values: [], traders: new Set<string>() };
      entry.quests += 1;
      if (typeof o.value === 'number') entry.values.push(o.value);
      entry.traders.add(String(task.trader));
      gated.set(id, entry);
    }
  }
  const found = new Map<string, Map<string, number>>();
  const walk = (node: unknown, path: string, depth: number) => {
    if (typeof node === 'string') {
      if (gated.has(node)) {
        const paths = found.get(node) ?? new Map<string, number>();
        paths.set(path, (paths.get(path) ?? 0) + 1);
        found.set(node, paths);
      }
    } else if (Array.isArray(node)) node.forEach((child) => walk(child, `${path}[]`, depth + 1));
    else if (typeof node === 'object' && node !== null) {
      for (const [key, child] of Object.entries(node)) {
        // Record keys (ids) become *, so paths group across records.
        const part = /^[0-9a-f]{24}$/i.test(key) || (depth === 2 && path.endsWith('.tasks')) ? '*' : key;
        if (gated.has(key)) {
          const paths = found.get(key) ?? new Map<string, number>();
          paths.set(`${path} (as key)`, (paths.get(`${path} (as key)`) ?? 0) + 1);
          found.set(key, paths);
        }
        walk(child, `${path}.${part}`, depth + 1);
      }
    }
  };
  for (const [name, doc] of Object.entries(docs)) walk(doc, name, 0);
  const textOf = (id: string) => {
    for (const dict of Object.values(dicts)) {
      for (const key of [id, `${id} name`, `${id} Name`, `${id} description`]) if (dict?.has(key)) return dict.get(key);
    }
    return undefined;
  };
  return [...gated].map(([id, g]) => {
    const where = [...(found.get(id) ?? new Map<string, number>())].map(([path, n]) => `${path} x${n}`).join(', ');
    const text = textOf(id);
    return `variable ${id}${text ? ` "${text.slice(0, 60)}"` : ''}: gates ${g.quests} quests (values ${Math.min(...g.values)}-${Math.max(...g.values)}, traders ${g.traders.size}); found at: ${where}`;
  });
}

const summary = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([kind, n]) => `${kind} ${n}`)
    .join(', ');

export async function fetchLive(mode: GameMode, options: FetchOptions = {}): Promise<GameData> {
  const { get = getJson, base = jsonBase(), log = console.log, layout = Boolean(process.env.CI) } = options;
  const docs: Partial<Record<Dataset, unknown>> = {};
  const dicts: Partial<Record<Dataset, Map<string, string>>> = {};
  const parts: Record<string, string> = {};

  for (const dataset of DATASETS) {
    let doc: unknown;
    try {
      doc = await getFirst(get, [datasetUrl(base, mode, dataset)]);
    } catch (error) {
      if (REQUIRED.includes(dataset)) throw new Error(`could not read "${dataset}": ${errorText(error)}`);
      parts[dataset] = `failed: ${errorText(error)}`;
      log(`  ! ${dataset}: skipped (${errorText(error)}); item names will be missing`);
      continue;
    }
    // Texts may also be part of the document itself, so a missing language file is not an error here;
    // the checks below catch texts that stay untranslated.
    let status: string;
    try {
      const lang = await getFirst(get, [datasetUrl(base, mode, dataset, DATA_LANG), `${base}/${dataset}_${DATA_LANG}`]);
      const dict = dictionaryOf(lang);
      dicts[dataset] = dict;
      const { applied, unsupported } = translateDocument(doc, dict);
      status = unsupported.length
        ? `ok, ${applied} texts; unread translation paths: ${unsupported.slice(0, 3).join(' ')}`
        : `ok, ${applied} texts`;
    } catch (error) {
      status = `ok, no language file (${errorText(error)})`;
    }
    docs[dataset] = doc;
    parts[dataset] = status;
    log(`  ${dataset}: ${status}`);
    if (layout) log(`    layout: ${describeLayout(doc)}`);
  }

  const { raw, found, unresolved, taskModes } = adaptJsonApi(docs, mode);
  const data = normalizeGameData(raw, {
    mode,
    source: 'tarkov.dev',
    lang: DATA_LANG,
    fetchedAt: new Date().toISOString(),
    parts,
  });

  const layouts = () =>
    Object.entries(docs)
      .map(([name, doc]) => `\n  ${name}: ${describeLayout(doc)}`)
      .join('');
  const empty = Object.entries(data.meta.counts).filter(([, count]) => count === 0);
  if (empty.length) {
    throw new Error(`no ${empty.map(([name]) => name).join(', ')} found (records: ${summary(found)}). Layout:${layouts()}`);
  }
  const keyNames = data.tasks.filter((t) => KEY_LIKE.test(t.name)).length;
  if (keyNames > data.tasks.length / 2) {
    throw new Error(`task names were not translated (${keyNames} of ${data.tasks.length}). Layout:${layouts()}`);
  }

  const missing = Object.values(unresolved).reduce((sum, n) => sum + n, 0);
  const untranslated = untranslatedTexts(data);
  parts.references = missing ? `ok, unresolved ids: ${summary(unresolved)}` : 'ok';
  parts.texts = untranslated ? `ok, ${untranslated} untranslated` : 'ok';
  log(`  records: ${summary(found)}; tasks per game mode in the file: ${summary(taskModes)}`);
  if (layout) {
    for (const line of gatingReport(docs.tasks, docs.traders)) log(`  ${line}`);
    for (const line of variableReport(docs, dicts)) log(`  ${line}`);
    const objectiveTypes = collection(docs.tasks, ['tasks'], (r) => typeof r.name === 'string').flatMap((t) =>
      (Array.isArray(t.objectives) ? t.objectives : []).map((o) => (o as { type?: unknown }).type),
    );
    log(`  objective types: ${summary(tally(objectiveTypes))}`);
  }
  if (missing) log(`  ! unresolved ids: ${summary(unresolved)}`);
  if (untranslated) log(`  ! ${untranslated} texts still look like translation keys`);
  return data;
}

async function main() {
  const { values } = parseArgs({
    options: {
      mode: { type: 'string', multiple: true },
      fixtures: { type: 'boolean', default: false },
      'if-missing': { type: 'boolean', default: false },
      'fallback-fixtures': { type: 'boolean', default: false },
    },
  });

  const modes = (values.mode ?? MODES) as GameMode[];
  const unknown = modes.filter((m) => !MODES.includes(m));
  if (unknown.length) throw new Error(`unknown mode: ${unknown.join(', ')} (use pvp or pve)`);

  mkdirSync(OUT_DIR, { recursive: true });
  for (const mode of modes) {
    const out = join(OUT_DIR, `${mode}.json`);
    const shown = relative(ROOT, out);
    if (values['if-missing'] && existsSync(out)) {
      console.log(`${shown} exists, skipped`);
      continue;
    }

    let data: GameData;
    if (values.fixtures) {
      data = fixtureData(mode);
    } else {
      try {
        console.log(`Fetching ${mode} data from ${jsonBase()}…`);
        data = await fetchLive(mode);
      } catch (error) {
        if (!values['fallback-fixtures']) throw error;
        console.warn(`  ! could not fetch ${mode} data (${errorText(error)}), using sample data instead`);
        data = fixtureData(mode);
      }
    }

    const json = JSON.stringify(data);
    writeFileSync(out, json);
    const { counts } = data.meta;
    const size = (Buffer.byteLength(json) / 1e6).toFixed(1);
    console.log(
      `${shown}: ${counts.tasks} tasks, ${counts.traders} traders, ${counts.stations} stations, ${counts.maps} maps, ${size} MB (${data.meta.source})`,
    );
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.error(`Data fetch failed: ${errorText(error)}`);
    console.error('No network? "npm run data:fixtures" builds the snapshots from sample data instead.');
    process.exitCode = 1;
  });
}
