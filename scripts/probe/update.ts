/**
 * Temporary, not part of the app: reads what a game update changed on the wiki in the places the app
 * keeps by hand, and prints it to the log of .github/workflows/probe-update.yml. It reads the wiki
 * the way the data step does (scripts/data/wiki.ts). Every line starts with its part in brackets, so
 * the log can be read part by part. To be taken out again before anything is merged.
 */
import { getJson } from '../data/http.ts';
import { buildMapData } from '../data/build-maps.ts';
import { slug } from '../data/build.ts';
import { readPublished } from '../data/published.ts';
import { parseInteractiveMap, parseLocation, type WikiInteractiveMap } from '../data/wiki-places.ts';
import { WIKI_AGENT, apiUrl, fetchPages, fileKey } from '../data/wiki.ts';
import { titleKey } from '../data/wikitext.ts';
import { readWiki, snapshotOf } from '../fetch-data.ts';
import { candidates } from '../guide-places/pictures.ts';
import type { GameMode } from '../../src/data/types.ts';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const array = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const num = (value: unknown) => (typeof value === 'number' ? value : 0);

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 300));
const get = async (url: string) => {
  await pause();
  return getJson(url, { headers: { 'user-agent': WIKI_AGENT } });
};

/** Prints a text with its part before every line. */
function say(part: string, lines: string | string[]) {
  for (const line of Array.isArray(lines) ? lines : lines.split('\n')) console.log(`[${part}] ${line}`);
}

const pagesOf = (response: unknown) => array(isObject(response) && isObject(response.query) ? response.query.pages : []);

interface Revision {
  at: string;
  size: number;
  comment: string;
}

/** The newest revisions of a page (none when there is no such page). */
async function revisions(title: string, limit = 12): Promise<Revision[]> {
  const response = await get(apiUrl({ action: 'query', prop: 'revisions', rvprop: 'timestamp|size|comment', rvlimit: String(limit), titles: title }));
  return pagesOf(response).flatMap((page) => array(page.revisions).map((r) => ({ at: text(r.timestamp), size: num(r.size), comment: text(r.comment).slice(0, 140) })));
}

/** A page's text as it was at a time (the newest revision up to then), or now. */
async function textAt(title: string, at?: string): Promise<{ at: string; text: string } | null> {
  const response = await get(
    apiUrl({ action: 'query', prop: 'revisions', rvprop: 'timestamp|content', rvslots: 'main', rvlimit: '1', titles: title, ...(at ? { rvstart: at, rvdir: 'older' } : {}) }),
  );
  const revision = pagesOf(response).flatMap((page) => array(page.revisions))[0];
  if (!revision) return null;
  const slots = isObject(revision.slots) && isObject(revision.slots.main) ? revision.slots.main : {};
  return { at: text(revision.timestamp), text: text(slots.content) };
}

/** The lines one text has and the other has not, in order. */
function lineDiff(before: string, after: string): { gone: string[]; added: string[] } {
  const clean = (value: string) => value.split('\n').map((line) => line.trim()).filter(Boolean);
  const [a, b] = [clean(before), clean(after)];
  const [inA, inB] = [new Set(a), new Set(b)];
  return { gone: a.filter((line) => !inB.has(line)), added: b.filter((line) => !inA.has(line)) };
}

const short = (line: string, max = 400) => (line.length > max ? `${line.slice(0, max)}…` : line);

const markerKey = (m: WikiInteractiveMap['markers'][number]) => `${m.category} | ${m.title} | ${Math.round(m.x)},${Math.round(m.y)}`;

/** What changed in an interactive map between a time and now. */
async function mapDiff(title: string, since: string) {
  const part = `MAP ${title}`;
  const [old, now] = [await textAt(title, since), await textAt(title)];
  if (!old || !now) return say(part, `no page, or no revision before ${since}`);
  const [a, b] = [parseInteractiveMap(old.text), parseInteractiveMap(now.text)];
  if (!a || !b) return say(part, 'a revision could not be read as an interactive map');
  say(part, `before: revision of ${old.at}, picture ${a.image} ${a.width}x${a.height}, ${a.markers.length} markers`);
  say(part, `now:    revision of ${now.at}, picture ${b.image} ${b.width}x${b.height}, ${b.markers.length} markers`);
  const names = [...new Set([...Object.keys(a.counts), ...Object.keys(b.counts)])].sort();
  for (const name of names) if ((a.counts[name] ?? 0) !== (b.counts[name] ?? 0)) say(part, `count ${name}: ${a.counts[name] ?? 0} -> ${b.counts[name] ?? 0}`);
  const [was, is] = [new Set(a.markers.map(markerKey)), new Set(b.markers.map(markerKey))];
  for (const key of [...was].filter((k) => !is.has(k)).sort()) say(part, `gone:  ${key}`);
  for (const key of [...is].filter((k) => !was.has(k)).sort()) say(part, `added: ${key}`);
}

/** The lines a page gained and lost since a time. */
async function pageDiff(part: string, title: string, since: string, max = 60) {
  const [old, now] = [await textAt(title, since), await textAt(title)];
  if (!now) return say(part, `${title}: no such page`);
  if (!old) return say(part, `${title}: new since ${since} (${now.text.length} characters)`);
  if (old.at === now.at) return say(part, `${title}: unchanged since ${old.at}`);
  const { gone, added } = lineDiff(old.text, now.text);
  say(part, `${title}: changed, ${old.at} -> ${now.at}; ${gone.length} lines gone, ${added.length} added`);
  for (const line of gone.slice(0, max)) say(part, `  - ${short(line)}`);
  for (const line of added.slice(0, max)) say(part, `  + ${short(line)}`);
}

/** The wiki's files whose names begin with a text. */
async function filesNamed(prefix: string) {
  const response = await get(apiUrl({ action: 'query', list: 'allimages', aiprefix: prefix, ailimit: '60', aiprop: 'size|url|timestamp' }));
  const files = array(isObject(response) && isObject(response.query) ? response.query.allimages : []);
  for (const f of files) say('FILES', `${text(f.name)} | ${num(f.width)}x${num(f.height)} | ${text(f.timestamp)} | ${text(f.url)}`);
  if (!files.length) say('FILES', `none named "${prefix}…"`);
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STORY = ['Story chapters', 'Tour', 'Falling Skies', 'Blue Fire', 'Accidental Witness', 'The Labyrinth (story chapter)', 'Batya', 'The Unheard', 'They Are Already Here', 'Boreas', 'The Price of Independence', 'The Ticket'];
const MAPS = ['Map:Factory', 'Map:Ground Zero'];
const NEW_MAP = 'End of the Line';
/** The site's own data folder, as the deploy passes it to the data step. */
const PUBLISHED = process.env.PUBLISHED ?? '';

async function main() {
  // 1. When the pages the app keeps by hand, and the maps that lost markers, were last changed.
  for (const title of [...MAPS, NEW_MAP, `Map:${NEW_MAP}`, 'Cultists', 'Changelog', ...STORY]) {
    const list = await revisions(title);
    if (!list.length) say('REV', `${title}: no such page`);
    for (const r of list) say('REV', `${title} | ${r.at} | ${r.size} | ${r.comment}`);
  }

  // 2. The markers the two maps lost since the data the site had (29 Dec 2026).
  for (const title of MAPS) await mapDiff(title, '2026-12-29T12:00:00Z');

  // 3. The new map: its page as the wiki has it, as the data step reads it, and its pictures.
  const aliases = new Map<string, string>();
  const pages = await fetchPages(get, [NEW_MAP, `Map:${NEW_MAP}`, 'Changelog'], aliases, async () => {});
  const location = pages.get(titleKey(NEW_MAP));
  if (location) {
    say('EOTL-PARSED', JSON.stringify(parseLocation(location), null, 1));
    say('EOTL-CATEGORIES', location.categories.join(' | '));
    say('EOTL-TEXT', location.text.slice(0, 40_000));
  } else say('EOTL-TEXT', 'no such page');
  const interactive = pages.get(titleKey(`Map:${NEW_MAP}`));
  say('EOTL-MAP', interactive ? interactive.text.slice(0, 4000) : 'no interactive map page');
  for (const prefix of ['End of the Line', 'End Of The Line', 'EndOfTheLine', 'Tunnel Map', 'EOTL']) await filesNamed(prefix);

  // 4. What the update brought, in the wiki's own list of changes.
  const changelog = pages.get(titleKey('Changelog'));
  say('CHANGELOG', changelog ? changelog.text.slice(0, 16_000) : 'no such page');

  // 5. The story's pages and the cultists' page since they were last read (12 and 14 Dec 2026).
  for (const title of STORY) await pageDiff('STORY', title, '2026-12-12T23:59:59Z');
  await pageDiff('CULTISTS', 'Cultists', '2026-12-14T23:59:59Z');

  // 6. The whole wiki as the data step reads it: the maps, and the guide pictures without places.
  const wiki = await readWiki({ log: (line) => say('WIKI', line) });
  for (const l of wiki.locations) {
    const map = wiki.interactiveMaps.get(titleKey(l.title));
    say('LOCATIONS', `${l.title} (${slug(l.title)}): ${map ? `interactive map, ${map.markers.length} markers, ${map.image} ${map.width}x${map.height}` : 'no interactive map'}; pictures: ${l.pictures.map((p) => `${p.title}: ${p.file}`).join('; ') || 'none'}`);
  }
  const today = new Date().toISOString().slice(0, 10);
  const modes = (['pvp', 'pve', 'seasonal'] as GameMode[]).map((mode) => snapshotOf(wiki, mode, today, 'wiki'));
  const guide: { pictures: Record<string, { map: string; places: [number, number, number][] }> } = JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'guide-places.json'), 'utf8'));
  const maps = buildMapData(wiki, 'wiki', guide.pictures);
  // The quests that came in the last 14 days, by the list the site keeps of them.
  const published = await readPublished(PUBLISHED, ['pvp', 'seasonal'], (url) => getJson(url), (line) => say('GUIDE', line));
  const newest = new Set(Object.values(published.snapshots).flatMap((data) => (data.meta.changes ?? []).flatMap((c) => c.added.map((q) => q.id))));
  say('GUIDE', `quests new in the last 14 days: ${[...newest].join(', ') || 'none known'}`);
  say('GUIDE', `quests: ${modes[0]?.tasks.length}; pictures that look like a marked map: ${candidates(maps, modes).pictures.length}`);
  for (const p of candidates(maps, modes).pictures) {
    const file = p.file.replace(/_/g, ' ');
    if (guide.pictures[fileKey(file)]) continue;
    const quests = modes[0]?.tasks.filter((t) => p.quests.includes(t.id)) ?? [];
    const recent = p.quests.some((id) => newest.has(id));
    say('GUIDE', `${recent ? 'NEW ' : ''}no places: ${file} | quests: ${p.quests.join(', ')} | maps: ${p.maps.join(', ')} | captions: ${p.captions.join(' / ')} | ${p.url}${quests.length ? '' : ' | (quest not in pvp)'}`);
  }
}

main().catch((error: unknown) => {
  console.error(`[FAILED] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  process.exitCode = 1;
});
