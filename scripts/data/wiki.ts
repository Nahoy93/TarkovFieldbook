/**
 * The Escape from Tarkov Wiki (escapefromtarkov.fandom.com) as a second source next to tarkov.dev,
 * read through its MediaWiki API. It is used to
 *  - leave out quests the wiki marks as removed from the game ("Historical content"),
 *  - explain the patch 1.1 unlock counters: the infobox says which loyalty tier a quest belongs
 *    to and how many quests of the tier must be completed ("LL2 quests completed: 3"),
 *  - list the events that run now and the current season with their quests (the seasonal mode),
 *  - and compare quests, maps and hideout levels with tarkov.dev, so differences can be shown.
 * The snapshot is still written when the wiki cannot be read; it then lacks these parts.
 */
import type {
  GameData,
  GameEvent,
  GameMap,
  GameMode,
  ItemRef,
  ProgressRequirement,
  Rewards,
  Task,
  Trader,
  WikiDiff,
  WikiNote,
} from '../../src/data/types.ts';
import {
  compareLocation,
  compareStation,
  parseHideout,
  parseLocation,
  type WikiHideout,
  type WikiLocation,
} from './wiki-compare.ts';
import {
  parseEvents,
  parseQuest,
  parseSeason,
  questInfobox,
  seasonRuns,
  type WikiEvent,
  type WikiPage,
  type WikiQuest,
  type WikiSeason,
} from './wiki-pages.ts';
import { looseKey, pageUrl, plainText, titleFromUrl, titleKey } from './wikitext.ts';

export const WIKI_BASE = 'https://escapefromtarkov.fandom.com';
export const WIKI_API = `${WIKI_BASE}/api.php`;
/** Sent as the user agent: a generic client name, no contact details. */
export const WIKI_AGENT = 'quest-data-sync/1.0';

export type Get = (url: string) => Promise<unknown>;

export interface WikiBundle {
  fetchedAt: string;
  /** Title keys of the pages in Category:Quests. */
  questPages: Set<string>;
  /** Parsed quest pages by title key. */
  quests: Map<string, WikiQuest>;
  /** Title key → title key of the page it leads to (redirects, "Immunity" → "Immunity (quest)"). */
  aliases: Map<string, string>;
  events: WikiEvent[];
  seasons: WikiSeason[];
  locations: Map<string, WikiLocation>;
  hideout?: WikiHideout;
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

const continuation = (response: unknown): Record<string, string> | undefined =>
  isObject(response) && isObject(response.continue)
    ? Object.fromEntries(Object.entries(response.continue).map(([k, v]) => [k, String(v)]))
    : undefined;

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

export const resolveTitle = (aliases: Map<string, string>, title: string) => {
  let key = titleKey(title);
  for (let i = 0; i < 5 && aliases.has(key); i++) key = aliases.get(key) as string;
  return key;
};

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Reads everything the snapshots need from the wiki: the quest category, the Events page, the
 * seasons, the hideout and location pages, and the quest pages of `questTitles` plus those of
 * running events and seasons. About 20 requests.
 */
export async function fetchWiki(
  questTitles: string[],
  locationTitles: string[],
  options: WikiFetchOptions,
): Promise<WikiBundle> {
  const { get, log = () => {}, pause = () => new Promise<void>((r) => setTimeout(r, 300)), today = todayIso() } = options;
  const aliases = new Map<string, string>();

  const questPages = new Set((await categoryMembers(get, 'Category:Quests', pause)).map(titleKey));
  if (!questPages.size) throw new Error('Category:Quests is empty');

  const seasonTitles = await categoryMembers(get, 'Category:Seasons', pause);
  const fixed = await fetchPages(get, ['Events', 'Hideout', ...seasonTitles, ...locationTitles], aliases, pause);
  const eventsPage = fixed.get(resolveTitle(aliases, 'Events'));
  const events = eventsPage ? parseEvents(eventsPage.text, today) : [];
  const seasons = seasonTitles.map((t) => fixed.get(resolveTitle(aliases, t))).filter((p): p is WikiPage => !!p).map(parseSeason);
  const hideoutPage = fixed.get(resolveTitle(aliases, 'Hideout'));
  const locations = new Map<string, WikiLocation>();
  for (const title of locationTitles) {
    const page = fixed.get(resolveTitle(aliases, title));
    if (page) locations.set(titleKey(title), parseLocation(page));
  }

  // A tarkov.dev link may point at a page of the same name that is no quest ("Immunity", a skill).
  const wanted = questTitles.map((title) => {
    const key = titleKey(title);
    const quest = `${key} (quest)`;
    if (!questPages.has(key) && questPages.has(quest)) aliases.set(key, quest);
    return questPages.has(key) || !questPages.has(quest) ? title : `${title} (quest)`;
  });
  const running = [
    ...events.filter((e) => e.active).flatMap((e) => e.quests),
    ...seasons.filter((s) => seasonRuns(s, today)).flatMap((s) => s.quests),
  ].filter((title) => questPages.has(titleKey(title)));

  const questPagesRead = await fetchPages(get, [...wanted, ...running], aliases, pause);
  const quests = new Map<string, WikiQuest>();
  for (const [key, page] of questPagesRead) if (questInfobox(page.text)) quests.set(key, parseQuest(page));

  log(
    `  wiki: ${questPages.size} quest pages, ${quests.size} read; events running: ${
      events.filter((e) => e.active).map((e) => e.name).join(', ') || 'none'
    }; seasons running: ${seasons.filter((s) => seasonRuns(s, today)).map((s) => s.title).join(', ') || 'none'}; ${
      locations.size
    } locations; hideout: ${hideoutPage ? 'ok' : 'missing'}`,
  );
  return {
    fetchedAt: new Date().toISOString(),
    questPages,
    quests,
    aliases,
    events,
    seasons,
    locations,
    hideout: hideoutPage ? parseHideout(hideoutPage) : undefined,
  };
}

const slug = (value: string) => looseKey(value).replace(/ /g, '-');

/** Short display text for a list of names. */
const listText = (names: string[]) => (names.length ? [...new Set(names)].join(', ') : '–');

/** Reward lines of a wiki-only quest in the snapshot's reward shape; what does not fit stays text. */
function wikiRewards(lines: string[], traderId: (name: string) => string | undefined): Rewards {
  const rewards: Rewards = { xp: 0, standing: [], items: [], offers: [], skills: [], traders: [], other: [] };
  for (const line of lines) {
    const plain = plainText(line);
    const xp = /^\+?([\d,]+)\s*EXP\b/i.exec(plain);
    const rep = /^(.+?)\s+Rep\s*([+-]?\d+(?:\.\d+)?)/i.exec(plain);
    const money = /^([\d,]+)\s+(Roubles|Dollars|Euros)\b/i.exec(plain);
    const item = /^(\d+)\s*×\s*\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/.exec(line.trim());
    if (xp) rewards.xp += Number(xp[1].replace(/,/g, ''));
    else if (rep && traderId(rep[1])) rewards.standing.push({ traderId: traderId(rep[1]) as string, value: Number(rep[2]) });
    else if (money) rewards.items.push({ item: { id: `wiki-${slug(money[2])}`, name: money[2] }, count: Number(money[1].replace(/,/g, '')) });
    else if (item) {
      const name = plainText(item[3] ?? item[2]);
      rewards.items.push({ item: { id: `wiki-${slug(item[2])}`, name } as ItemRef, count: Number(item[1]) });
    } else if (plain) rewards.other?.push(plain);
  }
  if (!rewards.other?.length) delete rewards.other;
  return rewards;
}

const compareText = (value: boolean) => (value ? 'yes' : 'no');

/** Where a tarkov.dev quest and its wiki page disagree. */
export function compareQuest(
  task: Task,
  wiki: WikiQuest,
  ctx: {
    traderName: (id: string) => string;
    mapName: (id: string) => string;
    taskTitle: (id: string) => string;
    taskName: (id: string) => string;
    title: (t: string) => string;
    /** The quest waits for an unlock counter. */
    gated: boolean;
    /** Other tarkov.dev quests of the same faction link to the same page (prestige versions): which is which is unknown. */
    shared: boolean;
  },
): WikiDiff[] {
  const diffs: WikiDiff[] = [];
  const trader = ctx.traderName(task.traderId);
  if (wiki.trader && looseKey(wiki.trader) !== looseKey(trader)) diffs.push({ field: 'trader', wiki: wiki.trader, tarkovDev: trader });

  if (wiki.level !== undefined && wiki.level !== task.minLevel) {
    diffs.push({ field: 'level', wiki: String(wiki.level), tarkovDev: String(task.minLevel) });
  }

  const wikiPrevious = wiki.previous.map(ctx.title);
  const tdPrevious = task.requires.map((r) => ctx.taskTitle(r.taskId));
  const onlyWiki = wiki.previous.filter((_, i) => !tdPrevious.includes(wikiPrevious[i]));
  const onlyTd = task.requires.filter((r) => !wikiPrevious.includes(ctx.taskTitle(r.taskId)));
  // "A or B or C" describes an unlock counter, which tarkov.dev has as such.
  if (!wiki.previousAny && !ctx.shared && (onlyWiki.length || onlyTd.length)) {
    diffs.push({ field: 'previous', wiki: listText(wiki.previous), tarkovDev: listText(task.requires.map((r) => ctx.taskName(r.taskId))) });
  }

  // The tier of a quest behind a counter is implied by the counter, so only other quests compare it.
  const wikiLoyalty = new Map<string, number>(wiki.loyalty.map((l) => [looseKey(l.trader), l.level]));
  if (wiki.tier !== undefined && !ctx.gated) wikiLoyalty.set(looseKey(trader), wiki.tier);
  const tdLoyalty = new Map<string, number>(
    task.traderRequirements.filter((r) => r.type === 'level').map((r) => [looseKey(ctx.traderName(r.traderId)), r.value]),
  );
  const loyaltyKeys = new Set([...wikiLoyalty.keys(), ...tdLoyalty.keys()]);
  const differs = [...loyaltyKeys].some((k) => (wikiLoyalty.get(k) ?? 1) !== (tdLoyalty.get(k) ?? 1));
  if (differs) {
    const show = (m: Map<string, number>, names: Map<string, string>) =>
      listText([...m].filter(([, level]) => level > 1).map(([k, level]) => `${names.get(k) ?? k} LL${level}`));
    const names = new Map<string, string>([
      ...wiki.loyalty.map((l) => [looseKey(l.trader), l.trader] as [string, string]),
      [looseKey(trader), trader],
      ...task.traderRequirements.map((r) => [looseKey(ctx.traderName(r.traderId)), ctx.traderName(r.traderId)] as [string, string]),
    ]);
    diffs.push({ field: 'loyalty', wiki: show(wikiLoyalty, names), tarkovDev: show(tdLoyalty, names) });
  }

  const counter = task.progress.find((p) => p.type === 'globalVariable')?.value;
  if ((wiki.tierQuests ?? undefined) !== counter && (wiki.tierQuests !== undefined || counter !== undefined)) {
    diffs.push({ field: 'counter', wiki: wiki.tierQuests === undefined ? '–' : String(wiki.tierQuests), tarkovDev: counter === undefined ? '–' : String(counter) });
  }

  // Maps: the quest's main map on tarkov.dev should be one of the locations the wiki names.
  // (Objectives list more maps, such as every map an item can be found on.)
  const sameMap = (a: string, b: string) => {
    const base = (name: string) => looseKey(name).replace(/\b(21|night|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
    return base(a) === base(b);
  };
  const wikiMaps = wiki.locations.filter((m) => !/^any/i.test(m));
  const mainMap = task.mapId ? ctx.mapName(task.mapId) : undefined;
  if (mainMap && wikiMaps.length && !wikiMaps.some((m) => sameMap(m, mainMap))) {
    diffs.push({ field: 'maps', wiki: listText(wikiMaps), tarkovDev: mainMap });
  }

  if (wiki.faction && task.faction !== wiki.faction) {
    diffs.push({ field: 'faction', wiki: wiki.faction.toUpperCase(), tarkovDev: task.faction === 'any' ? '–' : task.faction.toUpperCase() });
  }

  if (wiki.kappa !== undefined && wiki.kappa !== task.kappa) {
    diffs.push({ field: 'kappa', wiki: compareText(wiki.kappa), tarkovDev: compareText(task.kappa) });
  }
  return diffs;
}

/**
 * Adds the wiki's information to a snapshot (pure; the input is not changed):
 * removed quests are left out, quests behind a counter learn what it counts, differences are
 * recorded, and the events and season that run on `today` are listed with their quests,
 * adding wiki-only quests where tarkov.dev has none.
 */
export function applyWiki(data: GameData, wiki: WikiBundle, today: string): GameData {
  const mode: GameMode = data.meta.mode;
  const title = (t: string) => resolveTitle(wiki.aliases, t);
  const questOf = (task: Task) => {
    const t = titleFromUrl(task.wiki);
    return t ? wiki.quests.get(title(t)) : undefined;
  };

  const traders: Trader[] = data.traders.map((t) => ({ ...t }));
  const traderByName = new Map(traders.map((t) => [looseKey(t.name), t.id]));
  const traderId = (name: string) => traderByName.get(looseKey(name));
  const traderName = (id: string) => traders.find((t) => t.id === id)?.name ?? id;
  const mapName = (id: string) => data.maps.find((m) => m.id === id)?.name ?? id;
  const mapByName = new Map(data.maps.map((m) => [looseKey(m.name), m.id]));

  // 1. Leave out quests the wiki marks as removed, quests of the seasonal mode outside it, and
  //    quests the seasonal mode does not have.
  const removed: string[] = [];
  const notInSeason: string[] = [];
  const kept = data.tasks.filter((task) => {
    const quest = questOf(task);
    if (quest?.removed) {
      removed.push(task.name);
      return false;
    }
    if (mode === 'seasonal' && quest?.seasonalUnavailable) {
      notInSeason.push(task.name);
      return false;
    }
    return !(quest?.seasonal && mode !== 'seasonal');
  });
  const keptIds = new Set(kept.map((t) => t.id));

  // 2. What each unlock counter counts: the trader and tier most quests behind it name on the wiki.
  const votes = new Map<string, Map<string, number>>();
  for (const task of kept) {
    const quest = questOf(task);
    if (quest?.tier === undefined) continue;
    for (const p of task.progress) {
      if (p.type !== 'globalVariable' || !p.variableId) continue;
      const key = `${task.traderId}\u0000${quest.tier}`;
      const forVar = votes.get(p.variableId) ?? new Map<string, number>();
      forVar.set(key, (forVar.get(key) ?? 0) + 1);
      votes.set(p.variableId, forVar);
    }
  }
  const counterTier = new Map<string, { traderId: string; level: number }>();
  for (const [variableId, counts] of votes) {
    const [best] = [...counts].sort((a, b) => b[1] - a[1]);
    const [id, level] = best[0].split('\u0000');
    counterTier.set(variableId, { traderId: id, level: Number(level) });
  }

  const taskTitle = new Map(kept.map((t) => [t.id, title(titleFromUrl(t.wiki) ?? t.name)]));
  const pageUsers = new Map<string, number>();
  for (const t of kept) {
    const key = `${taskTitle.get(t.id)}\u0000${t.faction}`;
    pageUsers.set(key, (pageUsers.get(key) ?? 0) + 1);
  }
  // The seasonal mode skips some steps of a chain ("follows directly after X without completing Y").
  const skipped = (quest: WikiQuest | undefined, taskId: string) =>
    mode === 'seasonal' && !!quest?.seasonalSkips.some((t) => title(t) === taskTitle.get(taskId));
  const seasonNotes = (notes: WikiNote[]) => notes.filter((n) => n.kind !== 'seasonalChange' || mode === 'seasonal');
  let matched = 0;
  const unmatched: string[] = [];
  const tasks: Task[] = kept.map((task) => {
    const quest = questOf(task);
    const requires = task.requires.filter((r) => keptIds.has(r.taskId) && !skipped(quest, r.taskId));
    const progress: ProgressRequirement[] = task.progress.map((p) => {
      const tier = p.variableId ? counterTier.get(p.variableId) : undefined;
      return tier ? { ...p, tier } : p;
    });
    if (!quest) {
      unmatched.push(task.name);
      return { ...task, requires, progress };
    }
    matched++;
    const next: Task = { ...task, requires, progress };
    if (quest.tier !== undefined) next.tier = quest.tier;
    const notes = seasonNotes(quest.notes);
    if (notes.length) next.notes = notes;
    // Compared like the requirements above: without the steps the season skips.
    const compared = mode === 'seasonal' ? { ...quest, previous: quest.previous.filter((p) => !quest.seasonalSkips.some((s) => title(s) === title(p))) } : quest;
    const diffs = compareQuest(next, compared, {
      traderName,
      mapName,
      taskTitle: (id) => taskTitle.get(id) ?? id,
      taskName: (id) => kept.find((t) => t.id === id)?.name ?? id,
      title,
      gated: task.progress.some((p) => p.type === 'globalVariable'),
      shared: (pageUsers.get(`${taskTitle.get(task.id)}\u0000${task.faction}`) ?? 0) > 1,
    });
    if (diffs.length) next.diffs = diffs;
    return next;
  });

  // 3. Events and the season, with wiki-only quests where tarkov.dev has none.
  const byTitle = new Map(tasks.map((t) => [taskTitle.get(t.id) as string, t.id]));
  const added: Task[] = [];
  const traderFor = (name: string | undefined): string => {
    const known = traderId(name ?? '');
    if (known) return known;
    const id = `wiki-${slug(name || 'unknown')}`;
    if (!traders.some((t) => t.id === id)) traders.push({ id, name: name || '?', levels: [] });
    traderByName.set(looseKey(name || 'unknown'), id);
    return id;
  };
  // Objectives name maps in their text; "Night Factory" is one map, not also "Factory".
  const mapsIn = (text: string) => {
    const found = data.maps.filter((m) => text.includes(m.name));
    return found.filter((m) => !found.some((o) => o !== m && o.name.includes(m.name))).map((m) => m.id);
  };
  const wikiTask = (quest: WikiQuest): string | undefined => {
    const key = title(quest.title);
    if (byTitle.has(key)) return byTitle.get(key);
    if (quest.removed) return undefined;
    const id = `wiki-${slug(quest.title)}`;
    const maps = quest.locations.map((m) => mapByName.get(looseKey(m))).filter((m): m is string => !!m);
    const requirement = (trader: string, type: string, value: number) => {
      const id = traderId(trader);
      return id ? [{ traderId: id, type, compare: '>=', value }] : [];
    };
    const task: Task = {
      id,
      name: quest.title,
      traderId: traderFor(quest.trader),
      mapId: maps.length === 1 ? maps[0] : null,
      minLevel: quest.level ?? 1,
      faction: quest.faction ?? 'any',
      kappa: false,
      lightkeeper: false,
      wiki: pageUrl(WIKI_BASE, quest.title),
      requires: [],
      traderRequirements: [
        ...quest.loyalty.flatMap((l) => requirement(l.trader, 'level', l.level)),
        ...quest.reputation.flatMap((r) => requirement(r.trader, 'reputation', r.value)),
      ],
      progress: [],
      keys: [],
      objectives: quest.objectives.map((o, i) => ({
        id: `${id}-${i + 1}`,
        type: 'wiki',
        description: o.text,
        optional: o.optional,
        mapIds: mapsIn(o.text),
      })),
      rewards: wikiRewards(quest.rewards, traderId),
      source: 'wiki',
    };
    if (quest.tier !== undefined) task.tier = quest.tier;
    byTitle.set(key, id);
    added.push(task);
    // Prerequisites after the task is known, so chains within the season resolve. A previous quest
    // that is in neither source stays a note, so the quest does not look open too early.
    const notes = seasonNotes(quest.notes);
    const previous = quest.previous.filter((p) => !(mode === 'seasonal' && quest.seasonalSkips.some((t) => title(t) === title(p))));
    const known = (p: string) => {
      const other = wiki.quests.get(title(p));
      return byTitle.get(title(p)) ?? (other ? wikiTask(other) : undefined);
    };
    if (quest.previousAny && previous.length > 1) {
      // One of several quests unlocks it; the app checks those that are in the snapshot.
      const taskIds = previous.map(known).filter((id): id is string => !!id);
      notes.push({ kind: 'previousAny', text: previous.join(', '), quests: previous, ...(taskIds.length ? { taskIds } : {}) });
    } else {
      for (const p of previous) {
        const prev = known(p);
        if (prev) task.requires.push({ taskId: prev, status: ['complete'] });
        else notes.push({ kind: 'previous', text: p });
      }
    }
    if (notes.length) task.notes = notes;
    return id;
  };

  const events: GameEvent[] = [];
  for (const event of wiki.events) {
    if (!event.active || (event.seasonalOnly && mode !== 'seasonal')) continue;
    const taskIds = event.quests
      .map((q) => wiki.quests.get(title(q)))
      .filter((q): q is WikiQuest => !!q && !(q.seasonal && mode !== 'seasonal'))
      .map(wikiTask)
      .filter((id): id is string => !!id);
    events.push({
      id: slug(event.name),
      name: event.name,
      kind: 'event',
      start: event.start,
      wiki: pageUrl(WIKI_BASE, 'Events', event.heading),
      taskIds: [...new Set(taskIds)],
      seasonalOnly: event.seasonalOnly,
      ...(event.changes.length ? { changes: event.changes } : {}),
    });
  }
  if (mode === 'seasonal') {
    for (const season of wiki.seasons.filter((s) => seasonRuns(s, today))) {
      const taskIds = season.quests
        .map((q) => wiki.quests.get(title(q)))
        .filter((q): q is WikiQuest => !!q)
        .map(wikiTask)
        .filter((id): id is string => !!id);
      events.push({
        id: slug(season.title),
        name: season.title,
        kind: 'season',
        start: season.start,
        end: season.end,
        wiki: pageUrl(WIKI_BASE, season.title),
        taskIds: [...new Set(taskIds)],
        seasonalOnly: true,
        ...(season.modifiers.length ? { changes: season.modifiers.map((m) => `${m.name}: ${m.effect}`) } : {}),
      });
    }
  }

  // 4. Hideout: the seasonal mode needs no found-in-raid items (per the wiki), and the levels are compared.
  const noFir = mode === 'seasonal' && wiki.hideout?.seasonalNoFoundInRaid;
  const hideout = noFir
    ? data.hideout.map((s) => ({ ...s, levels: s.levels.map((l) => ({ ...l, items: l.items.map((i) => ({ ...i, foundInRaid: false })) })) }))
    : data.hideout;
  const hideoutDiffs = data.hideout.flatMap((station) => {
    const w = wiki.hideout?.stations.find((s) => looseKey(s.name) === looseKey(station.name));
    if (!w) return [];
    return compareStation(station, w, {
      station: (id) => data.hideout.find((s) => s.id === id)?.name ?? id,
      traders: data.traders,
    }).map((d) => ({ stationId: station.id, ...d }));
  });

  // 5. Maps: compared only with the page about them (not "Night Factory" with "Factory"); in the
  //    seasonal mode every map that links to a page gets the page's seasonal notes.
  const locationOf = (map: GameMap) => {
    const t = titleFromUrl(map.wiki);
    return t ? wiki.locations.get(titleKey(t)) : undefined;
  };
  const mapDiffs = data.maps.flatMap((map) => {
    const location = locationOf(map);
    if (!location || looseKey(location.title) !== looseKey(map.name)) return [];
    const diffs = compareLocation(map, location);
    return diffs.length ? [{ mapId: map.id, diffs }] : [];
  });
  const maps =
    mode === 'seasonal'
      ? data.maps.map((map) => {
          const seasonal = locationOf(map)?.seasonal ?? [];
          return seasonal.length ? { ...map, notes: seasonal.map((text) => ({ kind: 'seasonalChange' as const, text })) } : map;
        })
      : data.maps;

  const allTasks = [...tasks, ...added];
  return {
    ...data,
    meta: {
      ...data.meta,
      counts: { ...data.meta.counts, tasks: allTasks.length, traders: traders.length },
      parts: {
        ...data.meta.parts,
        wiki: `ok, ${matched} quests matched, ${removed.length} removed, ${added.length} added, ${events.length} events`,
      },
    },
    tasks: allTasks,
    traders,
    hideout,
    maps,
    events,
    wiki: {
      fetchedAt: wiki.fetchedAt,
      matched,
      unmatched,
      removed,
      ...(mode === 'seasonal' ? { notInSeason } : {}),
      maps: mapDiffs,
      hideout: hideoutDiffs,
    },
  };
}

/** The wiki titles a snapshot links to: its quests and its maps. */
export function wikiTitles(data: GameData): { quests: string[]; locations: string[] } {
  const titles = (links: (string | undefined)[]) =>
    [...new Set(links.map(titleFromUrl).filter((t): t is string => !!t))];
  return { quests: titles(data.tasks.map((t) => t.wiki)), locations: titles(data.maps.map((m) => m.wiki)) };
}


/** The snapshot when the wiki could not be read: unchanged, with the reason in its parts. */
export function withoutWiki(data: GameData, reason: string): GameData {
  return { ...data, meta: { ...data.meta, parts: { ...data.meta.parts, wiki: `failed: ${reason}` } } };
}
