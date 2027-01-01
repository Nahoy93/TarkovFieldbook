/**
 * Builds the game data snapshots the app reads: public/data/pvp.json, pve.json and seasonal.json,
 * all from the Escape from Tarkov Wiki; public/data/maps.json with the interactive maps and the
 * quests' pictures and places; and public/data/items.json with where items are found and how they
 * are crafted and traded. Every mode shares the last two. The wiki is read once (scripts/data/wiki.ts)
 * and every file is built from what it says (scripts/data/build.ts, build-maps.ts, build-items.ts).
 * public/data/game-ids.json gives the game's quest ids for reading its logs (scripts/data/game-ids.ts).
 *
 *   node scripts/fetch-data.ts                      read the wiki and build every mode
 *   node scripts/fetch-data.ts --mode pve           build one mode
 *   node scripts/fetch-data.ts --fixtures           build from the sample pages in fixtures/ (no network)
 *   node scripts/fetch-data.ts --if-missing         skip the files that already exist
 *   node scripts/fetch-data.ts --fallback-fixtures  use the sample pages if the wiki cannot be read
 *   node scripts/fetch-data.ts --published <url>    compare with the data the site serves now (its data
 *                                                   folder): list what changed in the quests, and fail
 *                                                   without writing if a count drops by more than 10 %
 *   node scripts/fetch-data.ts --allow-drop         with --published: only warn about such a drop
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { ChangedQuest, DataMeta, GameData, GameMode } from '../src/data/types.ts';
import { buildItemData } from './data/build-items.ts';
import { addCultists, addPositions, buildMapData, type CachePlaces, type CultistFile, type GuidePlaces, type MapPositions } from './data/build-maps.ts';
import { buildSnapshot } from './data/build.ts';
import type { ObjectivePlaces } from './data/objective-places.ts';
import { FIXTURE_GAME_TASKS, FIXTURE_GUIDE_MADE, FIXTURE_GUIDE_PLACES, fixtureBundle } from './data/fixtures.ts';
import { handWarnings, withHandPlaces, type HandMaps } from './data/hand-maps.ts';
import { CHANGES_FORMAT, DROP_LIMIT, countTable, dropText, findDrops, itemCounts, mapCounts, questChanges, readChanges, rollChanges, snapshotCounts, type Counts, type Drop } from './data/compare.ts';
import { guideCheck, guideWarnings, patchWarnings, placesWarnings } from './data/checks.ts';
import { buildGameIds, missingText } from './data/game-ids.ts';
import { getJson, postJson } from './data/http.ts';
import { readPublished, type Published } from './data/published.ts';
import { WIKI_AGENT, fetchWiki, type Get, type WikiBundle } from './data/wiki.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'data');
const MODES: GameMode[] = ['pvp', 'pve', 'seasonal'];

/** The places the guides' map pictures mark (made by matching them with the maps, see README), and when. */
const readGuidePlaces = (): { pictures: GuidePlaces; made?: string } => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'guide-places.json'), 'utf8'));
const readCachePlaces = (): CachePlaces => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'cache-places.json'), 'utf8')).maps;
/** The objectives' places approved by hand in the review view (scripts/guide-places/README.md). */
const readObjectivePlaces = (): ObjectivePlaces => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'objective-places.json'), 'utf8')).quests;
/** Maps made by hand from a picture of the wiki, for locations it has no interactive map of (see the file). */
const readHandMaps = (): HandMaps => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'hand-maps.json'), 'utf8')).maps;
/** How a position in the game becomes a point on each map's picture, made once from tarkov.dev's extracts (see the file). */
const readPositions = (): MapPositions => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'map-positions.json'), 'utf8')).maps;
/** Where cultists appear, from the wiki's page Cultists, read once (see the file). */
const readCultists = (): CultistFile => JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'cultist-areas.json'), 'utf8'));
/** The game ids made once from tarkov.dev, which the app also uses for progress saved before the wiki. */
const readIdTable = (): Record<string, string> => JSON.parse(readFileSync(join(ROOT, 'src', 'state', 'legacy-ids.json'), 'utf8')).tasks;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The new data would lose too much of what the site has now (see compare.ts). */
class DropError extends Error {
  readonly name = 'DropError';
}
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
      published: { type: 'string' },
      'allow-drop': { type: 'boolean', default: false },
    },
  });

  const modes = (values.mode ?? MODES) as GameMode[];
  const unknown = modes.filter((m) => !MODES.includes(m));
  if (unknown.length) throw new Error(`unknown mode: ${unknown.join(', ')} (use ${MODES.join(', ')})`);

  mkdirSync(OUT_DIR, { recursive: true });
  const outPath = (mode: GameMode) => join(OUT_DIR, `${mode}.json`);
  const mapsPath = join(OUT_DIR, 'maps.json');
  const itemsPath = join(OUT_DIR, 'items.json');
  const idsPath = join(OUT_DIR, 'game-ids.json');
  const missing = (path: string) => {
    if (values['if-missing'] && existsSync(path)) {
      console.log(`${relative(ROOT, path)} exists, skipped`);
      return false;
    }
    return true;
  };
  const wanted = modes.filter((mode) => missing(outPath(mode)));
  const mapsWanted = missing(mapsPath);
  const itemsWanted = missing(itemsPath);
  const idsWanted = missing(idsPath);
  if (!wanted.length && !mapsWanted && !itemsWanted && !idsWanted) return;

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
  const annotate = !fixtures && process.env.GITHUB_ACTIONS === 'true';
  const warn = (title: string, text: string) => warning(title, text, annotate);

  // 1. Everything is made before anything is written. The game ids are for every mode's quests.
  const built = new Map<GameMode, GameData>();
  for (const mode of idsWanted ? MODES : wanted) built.set(mode, snapshotOf(read.wiki, mode, today, read.source));
  const guide = fixtures ? { pictures: FIXTURE_GUIDE_PLACES, made: FIXTURE_GUIDE_MADE } : readGuidePlaces();
  const places = fixtures ? {} : readObjectivePlaces();
  const hand = fixtures ? {} : readHandMaps();
  const maps = mapsWanted ? buildMapData(read.wiki, read.source, guide.pictures, fixtures ? {} : readCachePlaces(), guide.made, places, hand) : undefined;
  const movedPictures = maps ? addPositions(maps.plans, readPositions()) : [];
  const movedCultists = maps ? addCultists(maps.plans, readCultists()) : [];
  const items = itemsWanted ? buildItemData(read.wiki, read.source) : undefined;

  // 2. The data online now (the deploy passes its address): what changed, and whether much would be lost.
  let published: Published | undefined;
  if (values.published) {
    console.log(`Reading the published data at ${values.published}…`);
    published = await readPublished(values.published, wanted, (url) => getJson(url), console.log);
  }
  const drops: Drop[] = [];
  const tables: string[] = [];
  const compare = (file: string, before: Counts | undefined, after: Counts) => {
    const found = before ? findDrops(file, before, after) : [];
    drops.push(...found);
    tables.push(countTable(file, before, after, found));
  };
  const changed: ChangedQuest[] = [];
  for (const mode of wanted) {
    const data = built.get(mode) as GameData;
    data.meta.changesFormat = CHANGES_FORMAT;
    // The sample pages are no real data to compare with.
    const before = fixtures ? undefined : published?.snapshots[mode];
    if (before) {
      const day = questChanges(before, data, before.meta.changesFormat === CHANGES_FORMAT);
      data.meta.changes = rollChanges(readChanges(before.meta.changes), day, today);
      changed.push(...day.changed);
      console.log(`  ${mode}: ${day.added.length} new, ${day.changed.length} changed and ${day.removed.length} removed quests since the published data`);
    }
    compare(`${mode}.json`, before && snapshotCounts(before), snapshotCounts(data));
  }
  if (maps) compare('maps.json', !fixtures && published?.maps ? mapCounts(published.maps) : undefined, mapCounts(maps));
  if (items) compare('items.json', !fixtures && published?.items ? itemCounts(published.items) : undefined, itemCounts(items));

  // 3. The game's quest ids, for reading its logs.
  const gameIds = idsWanted
    ? await buildGameIds({
        quests: [...built.values()].flatMap((data) => data.tasks),
        table: readIdTable(),
        wiki: read.wiki,
        ...(fixtures
          ? { tasks: FIXTURE_GAME_TASKS }
          : { readers: { get: (url: string) => getJson(url), post: (url: string, body: unknown) => postJson(url, body, { retries: 1 }) } }),
        ...(published?.gameIds ? { published: published.gameIds } : {}),
        fetchedAt: read.wiki.fetchedAt,
        log: console.log,
        warn,
      })
    : undefined;
  if (gameIds?.missing.length) warn('Quests without a game id', missingText(gameIds.missing));

  // What a patch brought that needs work by hand, and the data written by hand next to the new data.
  // These only warn: they never stop a deploy.
  for (const [title, text] of patchWarnings(read.wiki, built, maps, published?.snapshots)) warn(title, text);
  if (items && !fixtures) {
    if (!items.crafts.length) warn('No crafts', 'The wiki\'s Crafts page gave no crafts: its tables may have changed (scripts/data/wiki-trades.ts).');
    if (!items.barters.length) warn('No barter trades', 'The wiki\'s Barter trades page gave no trades: its tables may have changed (scripts/data/wiki-trades.ts).');
  }
  if (movedPictures.length)
    warn(
      'Map pictures changed',
      `${movedPictures.join(', ')}: the wiki uses another picture than the one the positions from screenshots were made for (scripts/data/map-positions.json). These maps show no position until they are made again.`,
    );
  if (movedCultists.length)
    warn(
      'Cultist areas left out',
      `${movedCultists.join(', ')}: the wiki uses another picture than the one the cultists' areas were placed on (scripts/data/cultist-areas.json). These maps show no cultist circles until they are placed again.`,
    );
  if (maps) {
    const check = guideCheck(maps, [...built.values()], guide.pictures, fixtures ? undefined : published?.maps, changed);
    for (const [title, text] of guideWarnings(check)) warn(title, text);
    for (const [title, text] of placesWarnings(withHandPlaces(places, hand, maps.plans), [...built.values()], maps)) warn(title, text);
    for (const [title, text] of handWarnings(hand, maps)) warn(title, text);
  }

  // 4. Stop before writing if much would be lost, unless that is allowed (a patch removed it).
  if (process.env.GITHUB_STEP_SUMMARY && published) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['### Game data compared with the published data', '', ...tables].join('\n'));
  }
  if (drops.length) {
    const list = drops.map(dropText).join('; ');
    if (!values['allow-drop']) {
      if (annotate) console.log(`::error title=${escape('Data dropped by more than 10 %', true)}::${escape(list)}`);
      throw new DropError(
        `the new data has lost more than ${DROP_LIMIT * 100} % of something, so nothing was written: ${list}. If that is right (a patch removed it), run the workflow by hand with "allow_drop".`,
      );
    }
    warn('Data dropped by more than 10 %, allowed', list);
  }

  // 5. Write.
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
  if (maps) {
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
  if (items) {
    const json = JSON.stringify(items);
    writeFileSync(itemsPath, json);
    const size = (Buffer.byteLength(json) / 1e6).toFixed(1);
    console.log(
      `${relative(ROOT, itemsPath)}: ${items.crafts.length} crafts, ${items.barters.length} barter trades, places for ${Object.keys(items.found).length} items, ${size} MB`,
    );
  }
  if (gameIds) {
    writeFileSync(idsPath, JSON.stringify(gameIds.ids));
    console.log(`${relative(ROOT, idsPath)}: ${Object.keys(gameIds.ids.tasks).length} game ids (${gameIds.ids.source})`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.error(`Data fetch failed: ${errorText(error)}`);
    if (!(error instanceof DropError)) console.error('No network? "npm run data:fixtures" builds the snapshots from the sample pages instead.');
    process.exitCode = 1;
  });
}
