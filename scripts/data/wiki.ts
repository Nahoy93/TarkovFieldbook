/**
 * Reads the Escape from Tarkov Wiki (escapefromtarkov.fandom.com), the app's only source of game
 * data, through its MediaWiki API. `fetchWiki` reads and parses every page a snapshot needs into a
 * WikiBundle; `buildSnapshot` (build.ts) turns that into the snapshot of each game mode.
 *
 * About 60 requests, a short pause between them. Page texts are CC BY-SA; the app credits the wiki.
 */
import { weaponBuildLinks, weaponBuilds } from './wiki-gunsmith.ts';
import { parseEvents, parseQuest, parseSeason, questInfobox, type WikiEvent, type WikiPage, type WikiQuest, type WikiSeason } from './wiki-pages.ts';
import {
  parseHideout,
  parseInteractiveMap,
  parseItem,
  parseLocation,
  parseTrader,
  type WikiHideout,
  type WikiInteractiveMap,
  type WikiItem,
  type WikiLocation,
  type WikiTrader,
} from './wiki-places.ts';
import { bullets, sectionBody, tables, titleKey, wikiLinks } from './wikitext.ts';
import { parseBarters, parseCrafts, type WikiBarter, type WikiCraft } from './wiki-trades.ts';

export const WIKI_BASE = 'https://escapefromtarkov.fandom.com';
export const WIKI_API = `${WIKI_BASE}/api.php`;
/** Sent as the user agent: a generic client name, no contact details. */
export const WIKI_AGENT = 'quest-data-sync/1.0';

export type Get = (url: string) => Promise<unknown>;

/** Everything a snapshot needs from the wiki, read and parsed. Keys are title keys (see titleKey). */
export interface WikiBundle {
  fetchedAt: string;
  /** Pages the wiki marks as removed from the game ("Historical content"). */
  removed: Set<string>;
  /** Current quest pages, and those of running events and seasons. */
  quests: Map<string, WikiQuest>;
  /** Title key → title key of the page it leads to (redirects, "Immunity" → "Immunity (quest)"). */
  aliases: Map<string, string>;
  events: WikiEvent[];
  seasons: WikiSeason[];
  locations: WikiLocation[];
  hideout?: WikiHideout;
  traders: WikiTrader[];
  /** Item pages the quests, the hideout and the maps link to. */
  items: Map<string, WikiItem>;
  /** File name key (see fileKey in build.ts) → address of the picture. */
  images: Map<string, string>;
  /** Interactive maps ("Map:Customs") by the title key of their location. */
  interactiveMaps: Map<string, WikiInteractiveMap>;
  /** The quest Lightkeeper's page says the way to him starts with ("The questline ... starts with [[X]]"). */
  lightkeeperStart?: string;
  /** The Crafts and Barter trades pages' rows (none when a page is missing or its tables changed). */
  crafts: WikiCraft[];
  barters: WikiBarter[];
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const array = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

export const apiUrl = (params: Record<string, string>) =>
  `${WIKI_API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;

export interface WikiFetchOptions {
  get: Get;
  log?: (line: string) => void;
  /** Pause between requests, to be gentle with the wiki. */
  pause?: () => Promise<void>;
  today?: string;
}

const continuation = (response: unknown): Record<string, string> | undefined =>
  isObject(response) && isObject(response.continue)
    ? Object.fromEntries(Object.entries(response.continue).map(([k, v]) => [k, String(v)]))
    : undefined;

/** All pages of a category (main namespace), following the API's continuation. */
export async function categoryMembers(get: Get, category: string, pause: () => Promise<void> = async () => {}): Promise<string[]> {
  const titles: string[] = [];
  let next: Record<string, string> = {};
  for (let i = 0; i < 20; i++) {
    await pause();
    const response = await get(apiUrl({ action: 'query', list: 'categorymembers', cmtitle: category, cmlimit: 'max', cmnamespace: '0', ...next }));
    const query = isObject(response) && isObject(response.query) ? response.query : {};
    titles.push(...array(query.categorymembers).map((m) => text(m.title)).filter(Boolean));
    const cont = continuation(response);
    if (!cont) break;
    next = cont;
  }
  return titles;
}

/**
 * Page sources and categories, 50 titles per request (the API's limit for page content), following
 * the API's continuation. Redirects are followed and recorded as aliases.
 */
export async function fetchPages(
  get: Get,
  titles: string[],
  aliases: Map<string, string>,
  pause: () => Promise<void> = async () => {},
): Promise<Map<string, WikiPage>> {
  const pages = new Map<string, WikiPage>();
  const unique = [...new Map(titles.map((t) => [titleKey(t), t])).values()];
  for (let i = 0; i < unique.length; i += 50) {
    let next: Record<string, string> = {};
    for (let round = 0; round < 10; round++) {
      await pause();
      const response = await get(
        apiUrl({
          action: 'query',
          prop: 'revisions|categories',
          rvprop: 'content',
          rvslots: 'main',
          cllimit: 'max',
          redirects: '1',
          titles: unique.slice(i, i + 50).join('|'),
          ...next,
        }),
      );
      const query = isObject(response) && isObject(response.query) ? response.query : {};
      for (const link of [...array(query.normalized), ...array(query.redirects)]) {
        if (text(link.from) && text(link.to)) aliases.set(titleKey(text(link.from)), titleKey(text(link.to)));
      }
      for (const page of array(query.pages)) {
        if (page.missing !== undefined || page.invalid !== undefined) continue;
        const revision = array(page.revisions)[0];
        const slots = revision && isObject(revision.slots) && isObject(revision.slots.main) ? revision.slots.main : {};
        const content = text(slots.content) || text(revision?.content);
        const categories = array(page.categories).map((c) => text(c.title).replace(/^Category:/, ''));
        const key = titleKey(text(page.title));
        const known = pages.get(key);
        // A continued response repeats the page with the rest of its categories (or its content).
        if (known) {
          known.text ||= content;
          known.categories.push(...categories.filter((c) => !known.categories.includes(c)));
        } else pages.set(key, { title: text(page.title), text: content, categories });
      }
      const cont = continuation(response);
      if (!cont) break;
      next = cont;
    }
  }
  return pages;
}

/** How pictures are keyed: "File:A_b.png" and "a b.png" are the same file. */
export const fileKey = (name: string) => name.replace(/^(?:file|image)\s*:/i, '').replace(/_/g, ' ').trim().toLowerCase();

/** The addresses of pictures, 50 files per request; files that do not exist are left out. */
export async function imageAddresses(get: Get, files: string[], pause: () => Promise<void> = async () => {}): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Map(files.map((f) => [fileKey(f), f])).values()];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    await pause();
    const response = await get(apiUrl({ action: 'query', prop: 'imageinfo', iiprop: 'url', redirects: '1', titles: batch.map((f) => `File:${f}`).join('|') }));
    const query = isObject(response) && isObject(response.query) ? response.query : {};
    // Each asked name leads to the file's own title through normalization and redirects.
    const next = new Map<string, string>();
    for (const link of [...array(query.normalized), ...array(query.redirects)]) next.set(fileKey(text(link.from)), fileKey(text(link.to)));
    const urls = new Map<string, string>();
    for (const page of array(query.pages)) {
      const url = text(array(page.imageinfo)[0]?.url);
      if (url) urls.set(fileKey(text(page.title)), url);
    }
    for (const file of batch) {
      let key = fileKey(file);
      for (let step = 0; step < 5 && !urls.has(key) && next.has(key); step++) key = next.get(key) as string;
      const url = urls.get(key);
      if (url) out.set(fileKey(file), url);
    }
  }
  return out;
}

export const resolveTitle = (aliases: Map<string, string>, title: string) => {
  let key = titleKey(title);
  for (let i = 0; i < 5 && aliases.has(key); i++) key = aliases.get(key) as string;
  return key;
};

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Links of a quest's objective and reward lines, of its item table and of its weapon builds: the items it names. */
function questLinks(page: WikiPage): string[] {
  const links: string[] = weaponBuildLinks(weaponBuilds(page.text));
  for (const heading of [/^objectives$/i, /^rewards$/i]) for (const b of bullets(sectionBody(page.text, heading))) links.push(...wikiLinks(b.text));
  for (const table of tables(page.text)) {
    if (table.some((row) => row.some((cell) => /related quest items/i.test(cell)))) for (const row of table) links.push(...wikiLinks(row.join(' ')));
  }
  return links;
}

/**
 * Reads everything the snapshots need from the wiki: the quest, event, season, location and trader
 * pages, the hideout, the interactive maps, the item pages the quests link to, and the addresses of
 * the pictures the app shows.
 */
export async function fetchWiki(options: WikiFetchOptions): Promise<WikiBundle> {
  const { get, log = () => {}, pause = () => new Promise<void>((r) => setTimeout(r, 300)), today = todayIso() } = options;
  const aliases = new Map<string, string>();

  const questList = await categoryMembers(get, 'Category:Quests', pause);
  if (!questList.length) throw new Error('Category:Quests is empty');
  const removed = new Set((await categoryMembers(get, 'Category:Historical content', pause)).map(titleKey));
  const eventContent = new Set((await categoryMembers(get, 'Category:Event content', pause)).map(titleKey));
  const seasonTitles = await categoryMembers(get, 'Category:Seasons', pause);
  const locationTitles = await categoryMembers(get, 'Category:Locations', pause);
  const traderTitles = await categoryMembers(get, 'Category:Traders', pause);

  const fixed = await fetchPages(
    get,
    ['Events', 'Hideout', 'Crafts', 'Barter trades', ...seasonTitles, ...locationTitles, ...traderTitles, ...locationTitles.map((t) => `Map:${t}`)],
    aliases,
    pause,
  );
  const page = (title: string) => fixed.get(titleKey(title));
  const eventsPage = page('Events');
  const events = eventsPage ? parseEvents(eventsPage.text, today) : [];
  const seasons = seasonTitles.map(page).filter((p): p is WikiPage => !!p).map(parseSeason);
  const hideoutPage = page('Hideout');
  const hideout = hideoutPage ? parseHideout(hideoutPage) : undefined;
  const crafts = parseCrafts(page('Crafts')?.text ?? '');
  const barters = parseBarters(page('Barter trades')?.text ?? '');
  // Locations with raids today: not the hideout, nor one of the past or still to come.
  const locations = locationTitles
    .map(page)
    .filter(
      (p): p is WikiPage =>
        !!p &&
        /\{\{\s*Infobox location/i.test(p.text) &&
        titleKey(p.title) !== 'hideout' &&
        !removed.has(titleKey(p.title)) &&
        !p.categories.includes('Upcoming Features'),
    )
    .map(parseLocation);
  const interactiveMaps = new Map<string, WikiInteractiveMap>();
  for (const location of locations) {
    const map = page(`Map:${location.title}`);
    const parsed = map ? parseInteractiveMap(map.text) : null;
    if (parsed) interactiveMaps.set(titleKey(location.title), parsed);
  }
  const traderPages = traderTitles.map(page).filter((p): p is WikiPage => !!p && /\{\{\s*Infobox character/i.test(p.text));
  const traders = traderPages.map(parseTrader);
  const lightkeeper = traderPages.find((p) => titleKey(p.title) === 'lightkeeper');
  const lightkeeperStart = lightkeeper ? /questline[^.\n]*?starts with\s*\[\[([^\]|#]+)/i.exec(lightkeeper.text)?.[1]?.trim() : undefined;

  // Quest pages: the current ones, and those of the events and seasons that run.
  const questPages = new Set(questList.map(titleKey));
  const running = [...events.filter((e) => e.active).flatMap((e) => e.quests), ...seasons.flatMap((s) => s.quests)].filter((title) =>
    questPages.has(titleKey(title)),
  );
  const current = questList.filter((t) => !removed.has(titleKey(t)) && !eventContent.has(titleKey(t)));
  const questRead = await fetchPages(get, [...current, ...running], aliases, pause);
  const quests = new Map<string, WikiQuest>();
  for (const [key, p] of questRead) if (questInfobox(p.text)) quests.set(key, parseQuest(p));

  // Item pages: what the quests, the hideout and the maps name.
  const known = new Set([...fixed.keys(), ...questRead.keys(), ...removed]);
  const linked = new Set<string>();
  for (const p of questRead.values()) for (const l of questLinks(p)) linked.add(l);
  for (const station of hideout?.stations ?? []) for (const level of station.levels) for (const i of level.items) linked.add(i.title);
  for (const location of locations) for (const k of location.keys) linked.add(k.title);
  const itemPages = await fetchPages(get, [...linked].filter((t) => !known.has(titleKey(t))), aliases, pause);
  const items = new Map<string, WikiItem>();
  for (const [key, p] of itemPages) {
    const item = parseItem(p);
    if (item) items.set(key, item);
  }

  // Pictures the app shows: item icons (also those of the quest and key tables), the hideout
  // modules, the traders, map pictures and the pictures of extracts and transits, the interactive
  // maps and their markers, and the pictures of the quests' guides.
  const files = new Set<string>();
  const add = (file?: string) => {
    if (file) files.add(file);
  };
  for (const item of items.values()) add(item.icon);
  for (const quest of quests.values()) for (const row of quest.items) add(row.icon);
  for (const station of hideout?.stations ?? []) add(station.image);
  for (const trader of traders) add(trader.image);
  for (const location of locations) {
    for (const k of location.keys) add(k.icon);
    for (const p of location.pictures) add(p.file);
    for (const e of [...location.extracts, ...location.transits]) add(e.image);
  }
  for (const map of interactiveMaps.values()) {
    add(map.image);
    for (const marker of map.markers) add(marker.image);
  }
  for (const row of [...crafts, ...barters]) for (const i of [...row.needs, ...row.gives]) add(i.icon);
  let guidePictures = 0;
  for (const quest of quests.values()) {
    if (quest.removed || quest.arena) continue;
    for (const picture of quest.pictures) add(picture.file);
    guidePictures += quest.pictures.length;
    for (const build of quest.weapons) {
      for (const picture of build.pictures) add(picture);
      for (const line of build.shopping) if ('icon' in line) add(line.icon);
    }
  }
  const images = await imageAddresses(get, [...files], pause);
  const markers = [...interactiveMaps.values()].reduce((n, map) => n + map.markers.length, 0);

  log(
    `  wiki: ${quests.size} quest pages (${removed.size} historical pages left out); events running: ${
      events.filter((e) => e.active).map((e) => e.name).join(', ') || 'none'
    }; ${locations.length} locations (${interactiveMaps.size} interactive maps, ${markers} markers); ${traders.length} traders; hideout: ${
      hideout ? `${hideout.stations.length} modules` : 'missing'
    }; ${crafts.length} crafts, ${barters.length} barter trades; ${items.size} item pages; ${guidePictures} guide pictures; ${images.size} of ${files.size} pictures`,
  );
  return {
    fetchedAt: new Date().toISOString(),
    removed,
    quests,
    aliases,
    events,
    seasons,
    locations,
    hideout,
    traders,
    items,
    images,
    interactiveMaps,
    lightkeeperStart,
    crafts,
    barters,
  };
}
