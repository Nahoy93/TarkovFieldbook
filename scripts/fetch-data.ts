/**
 * Builds the game data snapshots the app reads: public/data/pvp.json, pve.json and seasonal.json.
 * The data comes from tarkov.dev; the Escape from Tarkov Wiki adds events, the season's quests,
 * which quests were removed from the game and where the two sources disagree (scripts/data/wiki.ts).
 *
 *   node scripts/fetch-data.ts                      fetch every mode from tarkov.dev and the wiki
 *   node scripts/fetch-data.ts --mode pve           fetch one mode
 *   node scripts/fetch-data.ts --fixtures           build from the sample data in fixtures/ (no network)
 *   node scripts/fetch-data.ts --if-missing         skip modes whose snapshot already exists
 *   node scripts/fetch-data.ts --fallback-fixtures  use the sample data if tarkov.dev cannot be reached
 *   node scripts/fetch-data.ts --no-wiki            leave out the wiki
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { GameData, GameMode } from '../src/data/types.ts';
import { fixtureData, fixtureWikiGet } from './data/fixtures.ts';
import { HttpError, getJson } from './data/http.ts';
import {
  DATASETS,
  DATA_LANG,
  JSON_BASE,
  REQUIRED,
  adaptJsonApi,
  datasetUrl,
  describeLayout,
  type Dataset,
} from './data/json-api.ts';
import { normalizeGameData } from './data/normalize.ts';
import { dictionaryOf, translateDocument } from './data/translate.ts';
import { WIKI_AGENT, applyWiki, fetchWiki, wikiTitles, withoutWiki, type WikiBundle } from './data/wiki.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'data');
const MODES: GameMode[] = ['pvp', 'pve', 'seasonal'];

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

const summary = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([kind, n]) => `${kind} ${n}`)
    .join(', ');

export async function fetchLive(mode: GameMode, options: FetchOptions = {}): Promise<GameData> {
  const { get = getJson, base = jsonBase(), log = console.log, layout = Boolean(process.env.CI) } = options;
  const docs: Partial<Record<Dataset, unknown>> = {};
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
      const { applied, unsupported } = translateDocument(doc, dictionaryOf(lang));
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
  if (missing) log(`  ! unresolved ids: ${summary(unresolved)}`);
  if (untranslated) log(`  ! ${untranslated} texts still look like translation keys`);
  return data;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The wiki's part of every snapshot, read once for all of them. Live snapshots get the real wiki,
 * sample snapshots the sample pages. A wiki that cannot be read leaves the snapshots without it.
 */
export async function addWiki(
  snapshots: Map<GameMode, GameData>,
  options: { get?: Get; log?: (line: string) => void; today?: string; pause?: () => Promise<void> } = {},
): Promise<Map<GameMode, GameData>> {
  const { log = console.log, today: day = today(), pause } = options;
  const get = options.get ?? ((url: string) => getJson(url, { headers: { 'user-agent': WIKI_AGENT } }));
  const bundles = new Map<string, Promise<WikiBundle>>();
  const bundleFor = (source: GameData['meta']['source']) => {
    let bundle = bundles.get(source);
    if (!bundle) {
      const of = [...snapshots.values()].filter((d) => d.meta.source === source).map(wikiTitles);
      const quests = [...new Set(of.flatMap((t) => t.quests))];
      const locations = [...new Set(of.flatMap((t) => t.locations))];
      log(`Reading the wiki${source === 'fixtures' ? ' (sample pages)' : ''}…`);
      bundle =
        source === 'fixtures'
          ? fetchWiki(quests, locations, { get: fixtureWikiGet(), log, pause: async () => {}, today: day })
          : fetchWiki(quests, locations, { get, log, today: day, ...(pause ? { pause } : {}) });
      bundles.set(source, bundle);
    }
    return bundle;
  };

  const out = new Map<GameMode, GameData>();
  for (const [mode, data] of snapshots) {
    try {
      const withWiki = applyWiki(data, await bundleFor(data.meta.source), day);
      log(`  ${mode}: wiki ${withWiki.meta.parts.wiki}`);
      out.set(mode, withWiki);
    } catch (error) {
      log(`  ! ${mode}: the wiki could not be read (${errorText(error)}); the snapshot has no wiki part`);
      out.set(mode, withoutWiki(data, errorText(error)));
    }
  }
  return out;
}

async function main() {
  const { values } = parseArgs({
    options: {
      mode: { type: 'string', multiple: true },
      fixtures: { type: 'boolean', default: false },
      'if-missing': { type: 'boolean', default: false },
      'fallback-fixtures': { type: 'boolean', default: false },
      'no-wiki': { type: 'boolean', default: false },
    },
  });

  const modes = (values.mode ?? MODES) as GameMode[];
  const unknown = modes.filter((m) => !MODES.includes(m));
  if (unknown.length) throw new Error(`unknown mode: ${unknown.join(', ')} (use ${MODES.join(', ')})`);

  mkdirSync(OUT_DIR, { recursive: true });
  const outPath = (mode: GameMode) => join(OUT_DIR, `${mode}.json`);
  const snapshots = new Map<GameMode, GameData>();
  for (const mode of modes) {
    if (values['if-missing'] && existsSync(outPath(mode))) {
      console.log(`${relative(ROOT, outPath(mode))} exists, skipped`);
      continue;
    }
    if (values.fixtures) {
      snapshots.set(mode, fixtureData(mode));
      continue;
    }
    // The seasonal mode plays on the PvP data, so one download serves both.
    const same = mode === 'seasonal' ? snapshots.get('pvp') : mode === 'pvp' ? snapshots.get('seasonal') : undefined;
    if (same?.meta.source === 'tarkov.dev') {
      snapshots.set(mode, { ...structuredClone(same), meta: { ...structuredClone(same.meta), mode } });
      continue;
    }
    try {
      console.log(`Fetching ${mode} data from ${jsonBase()}…`);
      snapshots.set(mode, await fetchLive(mode));
    } catch (error) {
      if (!values['fallback-fixtures']) throw error;
      console.warn(`  ! could not fetch ${mode} data (${errorText(error)}), using sample data instead`);
      snapshots.set(mode, fixtureData(mode));
    }
  }

  const finished = values['no-wiki'] || !snapshots.size ? snapshots : await addWiki(snapshots);
  for (const [mode, data] of finished) {
    const json = JSON.stringify(data);
    writeFileSync(outPath(mode), json);
    const { counts } = data.meta;
    const size = (Buffer.byteLength(json) / 1e6).toFixed(1);
    console.log(
      `${relative(ROOT, outPath(mode))}: ${counts.tasks} tasks, ${counts.traders} traders, ${counts.stations} stations, ${counts.maps} maps, ${data.events?.length ?? 0} events, ${size} MB (${data.meta.source})`,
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
