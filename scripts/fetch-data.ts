/**
 * Builds the game data snapshots the app reads: public/data/pvp.json, pve.json and seasonal.json,
 * all from the Escape from Tarkov Wiki, and public/data/maps.json with the interactive maps and the
 * quests' pictures and places, which every mode shares. The wiki is read once (scripts/data/wiki.ts)
 * and every file is built from what it says (scripts/data/build.ts, scripts/data/build-maps.ts).
 * public/data/game-ids.json gives the game's quest ids for reading its logs (scripts/data/game-ids.ts).
 *
 *   node scripts/fetch-data.ts                      read the wiki and build every mode
 *   node scripts/fetch-data.ts --mode pve           build one mode
 *   node scripts/fetch-data.ts --fixtures           build from the sample pages in fixtures/ (no network)
 *   node scripts/fetch-data.ts --if-missing         skip the files that already exist
 *   node scripts/fetch-data.ts --fallback-fixtures  use the sample pages if the wiki cannot be read
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { DataMeta, GameData, GameMode } from '../src/data/types.ts';
import { buildMapData, type CachePlaces, type GuidePlaces } from './data/build-maps.ts';
import { buildSnapshot } from './data/build.ts';
import { FIXTURE_GAME_TASKS, FIXTURE_GUIDE_PLACES, fixtureBundle } from './data/fixtures.ts';
import { buildGameIds, missingText } from './data/game-ids.ts';
import { getJson, postJson } from './data/http.ts';
import { WIKI_AGENT, fetchWiki, type Get, type WikiBundle } from './data/wiki.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'data');
const MODES: GameMode[] = ['pvp', 'pve', 'seasonal'];

/** The places the guides' map pictures mark (made by matching them with the maps, see README). */
const readGuidePlaces = (): GuidePlaces => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'guide-places.json'), 'utf8')).pictures;
const readCachePlaces = (): CachePlaces => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'cache-places.json'), 'utf8')).maps;
/** The game ids made once from tarkov.dev, which the app also uses for progress saved before the wiki. */
const readIdTable = (): Record<string, string> => JSON.parse(readFileSync(join(ROOT, 'src', 'state', 'legacy-ids.json'), 'utf8')).tasks;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Text for a GitHub Actions workflow command, where %, line breaks (and in a title : and ,) have codes. */
const escape = (text: string, title = false) => {
  const out = text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  return title ? out.replace(/:/g, '%3A').replace(/,/g, '%2C') : out;
};

/** A warning: an annotation on the run in GitHub Actions (for real data), a line of the log otherwise. */
export function warning(title: string, text: string, annotate = process.env.GITHUB_ACTIONS === 'true') {
  if (annotate) console.log(`::warning title=${escape(title, true)}::${escape(text)}`);
  else console.warn(`  ! ${title}: ${text}`);
}

export interface FetchOptions {
  get?: Get;
  log?: (line: string) => void;
  /** Pause between requests to the wiki. */
  pause?: () => Promise<void>;
  today?: string;
}

/** Reads the live wiki, with a generic user agent and retries on server errors. */
export function readWiki(options: FetchOptions = {}): Promise<WikiBundle> {
  const { log = console.log, today = todayIso(), pause } = options;
  const get = options.get ?? ((url: string) => getJson(url, { headers: { 'user-agent': WIKI_AGENT } }));
  return fetchWiki({ get, log, today, ...(pause ? { pause } : {}) });
}

/**
 * The snapshot of one mode, checked: a wiki that gives no quests, traders, hideout or maps (a
 * changed page layout, say) fails here rather than publishing an empty app.
 */
export function snapshotOf(wiki: WikiBundle, mode: GameMode, today: string, source: DataMeta['source']): GameData {
  const data = buildSnapshot(wiki, mode, today, source);
  const empty = Object.entries(data.meta.counts).filter(([, count]) => count === 0);
  if (empty.length) {
    throw new Error(`the wiki gave no ${empty.map(([name]) => name).join(', ')} for ${mode} (${JSON.stringify(data.meta.parts)})`);
  }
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
  if (unknown.length) throw new Error(`unknown mode: ${unknown.join(', ')} (use ${MODES.join(', ')})`);

  mkdirSync(OUT_DIR, { recursive: true });
  const outPath = (mode: GameMode) => join(OUT_DIR, `${mode}.json`);
  const mapsPath = join(OUT_DIR, 'maps.json');
  const missing = (path: string) => {
    if (values['if-missing'] && existsSync(path)) {
      console.log(`${relative(ROOT, path)} exists, skipped`);
      return false;
    }
    return true;
  };
  const idsPath = join(OUT_DIR, 'game-ids.json');
  const wanted = modes.filter((mode) => missing(outPath(mode)));
  const mapsWanted = missing(mapsPath);
  const idsWanted = missing(idsPath);
  if (!wanted.length && !mapsWanted && !idsWanted) return;

  const today = todayIso();
  const sample = async () => {
    console.log('Reading the sample wiki pages in fixtures/ (not real game data)…');
    return { wiki: await fixtureBundle(today), source: 'fixtures' as const };
  };
  let read: { wiki: WikiBundle; source: DataMeta['source'] };
  if (values.fixtures) read = await sample();
  else {
    try {
      console.log('Reading the Escape from Tarkov Wiki…');
      read = { wiki: await readWiki({ today }), source: 'wiki' };
    } catch (error) {
      if (!values['fallback-fixtures']) throw error;
      console.warn(`  ! could not read the wiki (${errorText(error)}), using the sample pages instead`);
      read = await sample();
    }
  }

  const fixtures = read.source === 'fixtures';
  // The game ids are for every mode's quests, so every mode is built for them.
  const built = new Map<GameMode, GameData>();
  for (const mode of idsWanted ? MODES : wanted) built.set(mode, snapshotOf(read.wiki, mode, today, read.source));

  for (const mode of wanted) {
    const data = built.get(mode) as GameData;
    const json = JSON.stringify(data);
    writeFileSync(outPath(mode), json);
    const { counts } = data.meta;
    const size = (Buffer.byteLength(json) / 1e6).toFixed(1);
    console.log(
      `${relative(ROOT, outPath(mode))}: ${counts.tasks} quests, ${counts.traders} traders, ${counts.stations} stations, ${counts.maps} maps, ${data.events?.length ?? 0} events, ${size} MB (${data.meta.source}; ${data.meta.parts.items})`,
    );
  }
  if (mapsWanted) {
    const maps = buildMapData(read.wiki, read.source, fixtures ? FIXTURE_GUIDE_PLACES : readGuidePlaces(), fixtures ? {} : readCachePlaces());
    const json = JSON.stringify(maps);
    writeFileSync(mapsPath, json);
    const markers = maps.plans.reduce((n, plan) => n + plan.markers.length, 0);
    const pictures = Object.values(maps.pictures).reduce((n, list) => n + list.length, 0);
    const marked = Object.values(maps.pins).reduce((n, list) => n + list.filter((p) => p.reason === 'marked').length, 0);
    const total = Object.values(maps.pins).reduce((n, list) => n + list.length, 0);
    const size = (Buffer.byteLength(json) / 1e6).toFixed(1);
    console.log(
      `${relative(ROOT, mapsPath)}: ${maps.plans.length} maps, ${markers} markers, ${pictures} pictures of ${Object.keys(maps.pictures).length} quests, pins for ${Object.keys(maps.pins).length} quests (${total} pins, ${marked} marked in guide pictures), ${size} MB`,
    );
  }
  if (idsWanted) {
    const annotate = !fixtures && process.env.GITHUB_ACTIONS === 'true';
    const { ids, missing: without } = await buildGameIds({
      quests: [...built.values()].flatMap((data) => data.tasks),
      table: readIdTable(),
      wiki: read.wiki,
      ...(fixtures
        ? { tasks: FIXTURE_GAME_TASKS }
        : { readers: { get: (url: string) => getJson(url), post: (url: string, body: unknown) => postJson(url, body, { retries: 1 }) } }),
      fetchedAt: read.wiki.fetchedAt,
      log: console.log,
      warn: (title, text) => warning(title, text, annotate),
    });
    writeFileSync(idsPath, JSON.stringify(ids));
    console.log(`${relative(ROOT, idsPath)}: ${Object.keys(ids.tasks).length} game ids (${ids.source})`);
    if (without.length) warning('Quests without a game id', missingText(without), annotate);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.error(`Data fetch failed: ${errorText(error)}`);
    console.error('No network? "npm run data:fixtures" builds the snapshots from the sample pages instead.');
    process.exitCode = 1;
  });
}
