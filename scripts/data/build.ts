/**
 * Builds a game data snapshot from the Escape from Tarkov Wiki alone. Pure: the pages come in
 * read and parsed as a WikiBundle (see wiki.ts), one bundle serves every game mode.
 *
 * Texts are the wiki's (English). Ids are made from page titles ("Gunsmith - Part 1" becomes
 * "gunsmith-part-1"), so they stay the same from one day to the next.
 */
import type {
  DataMeta,
  GameData,
  GameEvent,
  GameMap,
  GameMode,
  HideoutStation,
  ItemRef,
  MapExit,
  Objective,
  ProgressRequirement,
  Rewards,
  Task,
  TaskKeys,
  TaskRequirement,
  Trader,
  TraderRequirement,
  WeaponBuild,
  WeaponSpec,
  WikiNote,
} from '../../src/data/types.ts';
import { wikiThumb } from '../../src/data/pictures.ts';
import { seasonRuns, type WikiObjective, type WikiQuest } from './wiki-pages.ts';
import { sameName, type WikiExit, type WikiLocation } from './wiki-places.ts';
import { WIKI_BASE, fileKey, resolveTitle, type WikiBundle } from './wiki.ts';
import { looseKey, pageUrl, plainText, titleKey } from './wikitext.ts';

export const slug = (value: string) => looseKey(value).replace(/ /g, '-');

/** A smaller copy of a wiki picture; the wiki's image server scales on request. */
export const thumb = wikiThumb;

/** The game's order of traders; others follow by name. */
const TRADER_ORDER = [
  'prapor',
  'therapist',
  'fence',
  'skier',
  'peacekeeper',
  'mechanic',
  'ragman',
  'jaeger',
  'lightkeeper',
  'taran',
  'btr driver',
  'radio station',
  'ref',
  'mr kerman',
  'voevoda',
  'survivor',
];

/** "Immunity (quest)" is the quest "Immunity". */
export const questName = (title: string) => title.replace(/\s*\(quest\)\s*$/i, '');

/** The maps: every location page with raids (not the hideout), and their ids by the names quests use. */
export function mapLookup(wiki: WikiBundle): { locations: WikiLocation[]; mapIdOf: (name: string) => string | undefined } {
  const locations = wiki.locations.filter((l) => l.extracts.length > 0 || l.duration !== undefined);
  const mapIds = new Map(locations.map((l) => [looseKey(l.title), slug(l.title)]));
  // Quests also name "Night Factory" and "Ground Zero 21+", which share a page with the day map.
  const mapIdOf = (name: string) =>
    mapIds.get(looseKey(name)) ?? mapIds.get(looseKey(name.replace(/^night\s+/i, '').replace(/\s*\(?21\+\)?\s*$/, '')));
  return { locations, mapIdOf };
}

/** Whether a page is a key or a keycard: by the item page's categories, or by the name when there is no page. */
export function isKeyItem(wiki: WikiBundle, name: string): boolean {
  const page = wiki.items.get(resolveTitle(wiki.aliases, name));
  return page ? page.categories.some((c) => /^(keys|keycards)$/i.test(c)) || /\bkey(?:card)?\b/i.test(page.title) : /\bkey(?:card)?\b/i.test(name);
}

const OBJECTIVE_TYPES: [RegExp, string][] = [
  [/^(?:find and )?(?:hand ?over|turn in)\b/i, 'giveItem'],
  [/^sell\b/i, 'sellItem'],
  [/^(?:find and )?mark\b/i, 'mark'],
  [/^(?:stash|plant|place|install|hide|leave|put)\b/i, 'plantItem'],
  [/^(?:locate and )?(?:eliminate|kill|neutralize|shoot)\b/i, 'shoot'],
  [/^(?:survive|extract)\b/i, 'extract'],
  [/^(?:modify|build|assemble)\b/i, 'buildWeapon'],
  [/^(?:locate and obtain|find|obtain|get|pick up|retrieve|acquire|purchase|buy)\b/i, 'findItem'],
  [/^(?:locate|visit|scout|investigate|check|explore|reach|return|go)\b/i, 'visit'],
];

/** Objectives on quest items get types of their own, so they are not counted as items to collect. */
const QUEST_ITEM_TYPES: Record<string, string> = { giveItem: 'giveQuestItem', plantItem: 'plantQuestItem', findItem: 'findQuestItem' };

/** What an objective line asks for, by its first words ("Hand over …" is 'giveItem'). */
export const objectiveType = (text: string) => OBJECTIVE_TYPES.find(([re]) => re.test(text))?.[1] ?? 'other';

const CURRENCIES = /^(roubles|dollars|euros)$/i;

/**
 * A hand-over that names no item page ("Hand over any 10 items from the Food category", "Hand over
 * 50 found in raid WARTECH brand equipment") counts its own words as the item. "Hand over the items"
 * after such a find line ("Find 4 items from the Medkits category in raid") hands over what that names.
 */
export function textItems(line: WikiObjective, found?: WikiObjective): Pick<Objective, 'itemText' | 'count' | 'foundInRaid'> {
  const back = found && /^(?:find and )?(?:hand ?over|turn in) the items?\b/i.test(line.text);
  const named = back ? found : line;
  // The line has no link to count before, so its first number counts ("Hand over any 10 items …").
  const number = /(?:^|\s)(\d[\d,]*)(?=\s|$)/.exec(named.text)?.[1];
  const count = named.count ?? (number ? Number(number.replace(/,/g, '')) : /\b(?:any|one)\b/i.test(named.text) ? 1 : undefined);
  if (!count) return {};
  // "Find 4 items … in raid" and "Hand over 10 any in raid …" ask for items found in raid too.
  const fir = named.foundInRaid || line.foundInRaid || /\bin raid\b/i.test(named.text);
  return { itemText: named.text, count, ...(fir ? { foundInRaid: true } : {}) };
}

/**
 * Items: one reference per item page, with the page's icon or one a table shows. The snapshots and
 * items.json make their references the same way, so an item has one id everywhere.
 */
export function itemRefs(wiki: WikiBundle): { item: (name: string, icon?: string) => ItemRef; items: Map<string, ItemRef> } {
  const items = new Map<string, ItemRef>();
  const item = (name: string, icon?: string): ItemRef => {
    const key = resolveTitle(wiki.aliases, name);
    const page = wiki.items.get(key);
    let ref = items.get(key);
    if (!ref) {
      const pageTitle = page?.title ?? name;
      ref = { id: slug(pageTitle), name: pageTitle };
      items.set(key, ref);
    }
    if (!ref.icon) {
      const url = wikiImage(wiki, page?.icon, 64) ?? wikiImage(wiki, icon, 64);
      if (url) ref.icon = url;
    }
    return ref;
  };
  return { item, items };
}

/** The address of a wiki picture the data step looked up, as a thumbnail when a width is given. */
export function wikiImage(wiki: WikiBundle, file: string | undefined, width?: number): string | undefined {
  const url = file ? wiki.images.get(fileKey(file)) : undefined;
  return url && width ? thumb(url, width) : url;
}

export function buildSnapshot(wiki: WikiBundle, mode: GameMode, today: string, source: DataMeta['source'] = 'wiki'): GameData {
  const title = (t: string) => resolveTitle(wiki.aliases, t);
  const imageUrl = (file: string | undefined, width?: number) => wikiImage(wiki, file, width);
  const { item, items } = itemRefs(wiki);
  // Quest items are found during the quest itself and stay in the quest inventory.
  const isQuestItem = (name: string) => !!wiki.items.get(title(name))?.categories.some((c) => /^quest items$/i.test(c));
  const isKey = (name: string) => isKeyItem(wiki, name);

  // Traders: those with a page, and any other quest giver.
  const traderPages = new Map(wiki.traders.map((t) => [looseKey(t.title), t]));
  const traderByKey = new Map<string, Trader>();
  const traderId = (name: string | undefined, create = false): string | undefined => {
    if (!name) return undefined;
    const key = looseKey(name);
    const known = traderByKey.get(key);
    if (known) return known.id;
    const page = traderPages.get(key);
    if (!page && !create) return undefined;
    const trader: Trader = { id: slug(page?.title ?? name), name: page?.title ?? name, levels: page?.levels ?? [] };
    const image = imageUrl(page?.image, 128);
    if (image) trader.image = image;
    traderByKey.set(key, trader);
    return trader.id;
  };
  const isTrader = (name: string) => traderPages.has(looseKey(name)) || traderByKey.has(looseKey(name));

  const { locations, mapIdOf } = mapLookup(wiki);

  // 1. Quests.
  const questTitles = new Set<string>();
  for (const quest of wiki.quests.values()) questTitles.add(title(quest.title));
  const isItemLink = (quest: WikiQuest, name: string) => {
    const key = title(name);
    if (questTitles.has(key) || mapIdOf(name) || isTrader(name)) return false;
    return wiki.items.has(key) || quest.items.some((i) => title(i.title) === key);
  };
  // The seasonal mode skips some steps of a chain ("follows directly after X without completing Y").
  const forMode = (quest: WikiQuest): WikiQuest => ({
    ...quest,
    level: mode === 'pve' ? (quest.levelPve ?? quest.level) : quest.level,
    previous:
      mode === 'seasonal' ? quest.previous.filter((p) => !quest.seasonalSkips.some((s) => title(s) === title(p))) : quest.previous,
  });
  const seasonNotes = (notes: WikiNote[]) => notes.filter((n) => n.kind !== 'seasonalChange' || mode === 'seasonal');

  const objectives = (quest: WikiQuest, id: string): Objective[] => {
    const firFound = new Set(
      quest.objectives
        .filter((o) => o.foundInRaid && objectiveType(o.text) === 'findItem')
        .flatMap((o) => o.links.map(title)),
    );
    for (const row of quest.items) if (row.foundInRaid) firFound.add(title(row.title));
    // "Find 3 X in raid", then "Hand over the items": the count is on the find line or in the item table.
    const findCounts = new Map<string, number>();
    for (const o of quest.objectives) {
      if (o.count && objectiveType(o.text) === 'findItem') for (const l of o.links) findCounts.set(title(l), o.count);
    }
    const countOf = (o: WikiObjective, name: string) =>
      o.count ?? findCounts.get(title(name)) ?? quest.items.find((r) => title(r.title) === title(name))?.count ?? 1;
    // "Hand over the item to [[Fence]]" hands over what the find line before it names.
    let found: WikiObjective | undefined;
    return quest.objectives.map((o: WikiObjective, i): Objective => {
      const type = objectiveType(o.text);
      const line = o;
      const objective: Objective = {
        id: `${id}-${i + 1}`,
        type,
        description: o.text,
        optional: o.optional,
        mapIds: [...new Set(o.links.map(mapIdOf).filter((m): m is string => !!m))],
      };
      let linked = o.links.filter((l) => isItemLink(quest, l));
      if (type === 'findItem' && !o.optional) found = o;
      if (type === 'giveItem' && !linked.length && found) {
        linked = found.links.filter((l) => isItemLink(quest, l));
        o = { ...o, count: o.count ?? found.count, foundInRaid: o.foundInRaid || found.foundInRaid };
      }
      const icon = (name: string) => quest.items.find((r) => title(r.title) === title(name))?.icon;
      if (type === 'mark') {
        const marker = linked.find((l) => /marker/i.test(l)) ?? (/ms2000/i.test(o.text) ? 'MS2000 Marker' : undefined);
        if (marker) objective.markerItem = item(marker, icon(marker));
      } else if (linked.length && QUEST_ITEM_TYPES[type]) {
        // "Stash X at [[Dorm room 303 key|Dorm room 303]]": the key to the place is no item to stash.
        if (type === 'plantItem' && linked.some((l) => !isKey(l))) linked = linked.filter((l) => !isKey(l));
        const goods = linked.filter((l) => !isQuestItem(l));
        if (!goods.length) {
          objective.type = QUEST_ITEM_TYPES[type];
          objective.questItem = item(linked[0], icon(linked[0]));
        } else {
          objective.items = goods.map((l) => item(l, icon(l)));
          objective.count = countOf(o, goods[0]);
          if (o.foundInRaid || (type === 'giveItem' && goods.some((l) => firFound.has(title(l))))) objective.foundInRaid = true;
        }
      } else if (type === 'giveItem' && !linked.length && !line.optional) {
        Object.assign(objective, textItems(line, found));
      }
      return objective;
    });
  };

  const rewards = (quest: WikiQuest): Rewards => {
    const out: Rewards = { xp: 0, standing: [], items: [], offers: [], skills: [], traders: [], other: [] };
    for (const line of quest.rewards) {
      const plain = plainText(line);
      const xp = /^\+?([\d,]+)\s*(?:EXP|XP)\b/i.exec(plain);
      const rep = /^(.+?)\s+Rep(?:utation)?\s*([+-]?\d+(?:\.\d+)?)/i.exec(plain);
      const money = /^([\d,]+)\s+(Roubles|Dollars|Euros)\b/i.exec(plain);
      const skill = /^\+?(\d+)\s+(.+?)\s+skill levels?$/i.exec(plain.replace(/\s+skill(?=\s+skill)/i, ''));
      const offer = /^unlocks? (?:the )?purchase of\s+\[\[([^\]|]+)(?:\|([^\]]*))?\]\].*?\bat\s+\[\[([^\]|#]+)[^\]]*\]\]\s*(?:LL|loyalty level)\s*(\d+)/i.exec(line.trim());
      const unlockTrader = /^unlocks?\s+(?:the\s+)?(?:trader\s+)?\[\[([^\]|#]+)[^\]]*\]\](?:\s+as\s+(?:an?\s+)?trader)?\s*$/i.exec(line.trim());
      const goods = /^(\d[\d,]*)\s*(?:×|x)?\s*\[\[([^\]|#]+)(?:\|([^\]]*))?\]\]/i.exec(line.trim());
      const rewardTrader = rep ? traderId(rep[1]) : undefined;
      if (xp) out.xp += Number(xp[1].replace(/,/g, ''));
      else if (rep && rewardTrader) out.standing.push({ traderId: rewardTrader, value: Number(rep[2]) });
      else if (money) out.items.push({ item: item(money[2][0].toUpperCase() + money[2].slice(1).toLowerCase()), count: Number(money[1].replace(/,/g, '')) });
      else if (skill) out.skills.push({ name: skill[2].trim(), level: Number(skill[1]) });
      else if (offer && traderId(offer[3])) {
        const ref = item(offer[1]);
        out.offers.push({ traderId: traderId(offer[3]) as string, level: Number(offer[4]), item: offer[2] ? { ...ref, name: plainText(offer[2]) } : ref });
      } else if (unlockTrader && isTrader(unlockTrader[1])) {
        const id = traderId(unlockTrader[1], true) as string;
        out.traders.push({ id, name: unlockTrader[1].trim() });
      } else if (goods && !CURRENCIES.test(goods[2])) {
        const ref = item(goods[2]);
        out.items.push({ item: goods[3] ? { ...ref, name: plainText(goods[3]) } : ref, count: Number(goods[1].replace(/,/g, '')) });
      } else if (plain) out.other?.push(plain);
    }
    if (!out.other?.length) delete out.other;
    return out;
  };

  // Gunsmith quests: the weapon, its specifications and the guide's example build.
  const weaponBuilds = (quest: WikiQuest): WeaponBuild[] =>
    quest.weapons.map((b, i) => {
      // The build notes are the page's, for all its weapons: shown once, with the first.
      const notes = [...b.notes, ...(i === 0 ? b.buildNotes : [])];
      return {
        weapon: item(b.weapon),
        specs: b.specs.map(({ parts, ...spec }): WeaponSpec => ({ ...spec, ...(parts?.length ? { parts: parts.map((p) => item(p)) } : {}) })),
        notes,
        shopping: b.shopping.map((line) =>
          'heading' in line
            ? line
            : {
                item: item(line.title, line.icon),
                ...(line.variant ? { variant: line.variant } : {}),
                sellers: line.sellers.map((s) => {
                  const id = traderId(s.trader);
                  return { ...(id ? { traderId: id } : {}), trader: s.trader, offers: s.offers };
                }),
              },
        ),
        pictures: b.pictures.flatMap((file) => {
          const url = imageUrl(file);
          return url ? [{ url, thumb: thumb(url, 480) }] : [];
        }),
      };
    });

  const byTitle = new Map<string, string>();
  const tasks: Task[] = [];
  const pending = new Set<string>();
  const removed = (t: string) => wiki.removed.has(title(t));

  /** Adds a quest page as a task, with the quests it needs first; returns its id, or undefined when it is not in this mode. */
  const addQuest = (quest: WikiQuest): string | undefined => {
    const key = title(quest.title);
    if (byTitle.has(key)) return byTitle.get(key);
    // Quests of Arena, the separate game, share the wiki's quest category.
    if (pending.has(key) || quest.removed || quest.arena) return undefined;
    if (mode === 'seasonal' ? quest.seasonalUnavailable : quest.seasonal) return undefined;
    pending.add(key);
    const page = forMode(quest);
    const id = slug(questName(quest.title));
    const giver = traderId(quest.trader ?? 'Unknown', true) as string;
    const maps = [...new Set(quest.locations.map(mapIdOf).filter((m): m is string => !!m))];
    const loyalty = (trader: string, level: number): TraderRequirement[] => {
      const id = traderId(trader);
      return id && level > 1 ? [{ traderId: id, type: 'level', compare: '>=', value: level }] : [];
    };
    // A quest behind a counter waits for completed quests of its tier ("LL2 quests completed: 3").
    const counter = quest.tierQuests !== undefined && quest.tier !== undefined;
    const task: Task = {
      id,
      name: questName(quest.title),
      traderId: giver,
      mapId: maps.length === 1 ? maps[0] : null,
      minLevel: page.level ?? 1,
      faction: quest.faction ?? 'any',
      kappa: false,
      lightkeeper: false,
      wiki: pageUrl(WIKI_BASE, quest.title),
      requires: [],
      traderRequirements: [
        // The quest's own tier needs that loyalty level, unless a counter stands for it.
        ...(quest.tier !== undefined && !counter && !quest.loyalty.some((l) => looseKey(l.trader) === looseKey(quest.trader ?? ''))
          ? loyalty(quest.trader ?? '', quest.tier)
          : []),
        ...quest.loyalty.flatMap((l) => loyalty(l.trader, l.level)),
        ...quest.reputation.flatMap((r) => {
          const id = traderId(r.trader);
          return id ? [{ traderId: id, type: 'reputation', compare: r.compare ?? '>=', value: r.value }] : [];
        }),
      ],
      progress: counter
        ? [{ type: 'globalVariable', compare: '>=', value: quest.tierQuests, traderIds: [giver], tier: { traderId: giver, level: quest.tier } } as ProgressRequirement]
        : [],
      keys: [],
      objectives: objectives(quest, id),
      rewards: rewards(quest),
    };
    if (quest.tier !== undefined) task.tier = quest.tier;
    const builds = weaponBuilds(quest);
    if (builds.length) task.weaponBuilds = builds;
    const keys = quest.items.filter((row) => /required/i.test(row.requirement) && isKey(row.title)).map((row) => item(row.title, row.icon));
    if (keys.length) task.keys = [{ mapId: task.mapId, keys: [...new Map(keys.map((k) => [k.id, k])).values()] } satisfies TaskKeys];
    byTitle.set(key, id);
    tasks.push(task);

    // Previous quests after the task is known, so chains resolve. A previous quest that is not in
    // this snapshot stays a note, so the quest does not look open too early.
    const notes = seasonNotes(quest.notes);
    const known = (p: string) => {
      const other = wiki.quests.get(title(p));
      return byTitle.get(title(p)) ?? (other ? addQuest(other) : undefined);
    };
    const requires: TaskRequirement[] = [];
    if (quest.previousAny && page.previous.length > 1) {
      // One of several quests unlocks it; with a counter the counter says the same.
      if (!counter) {
        const taskIds = page.previous.map(known).filter((t): t is string => !!t);
        notes.push({ kind: 'previousAny', text: page.previous.map(questName).join(', '), quests: page.previous.map(questName), ...(taskIds.length ? { taskIds } : {}) });
      }
    } else {
      for (const p of page.previous) {
        const prev = known(p);
        const delay = quest.previousDelay[titleKey(p)];
        if (prev) requires.push({ taskId: prev, status: [quest.previousStatus[titleKey(p)] ?? 'complete'], ...(delay ? { delay } : {}) });
        else if (!removed(p)) notes.push({ kind: 'previous', text: questName(p) });
      }
    }
    task.requires = requires;
    if (notes.length) task.notes = notes;
    pending.delete(key);
    return id;
  };

  // Running events and the current season, with their quests.
  const events: GameEvent[] = [];
  for (const event of wiki.events) {
    if (!event.active || (event.seasonalOnly && mode !== 'seasonal')) continue;
    const taskIds = event.quests
      .map((q) => wiki.quests.get(title(q)))
      .filter((q): q is WikiQuest => !!q && !(q.seasonal && mode !== 'seasonal'))
      .map(addQuest)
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
        .map(addQuest)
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
  // Every other current quest: not of the past, not of an event.
  for (const quest of wiki.quests.values()) if (!quest.event && !quest.seasonal) addQuest(quest);
  const byId = new Map(tasks.map((t) => [t.id, t]));

  // Choices: quests whose "{{Multiple choice}}" notes name each other. Doing one fails the others.
  const choices = new Map([...wiki.quests.values()].map((q) => [title(q.title), new Set(q.choices.map(title))]));
  for (const [key, others] of choices) {
    const id = byTitle.get(key);
    if (!id) continue;
    const exclusive = [...others].filter((o) => choices.get(o)?.has(key)).map((o) => byTitle.get(o)).filter((o): o is string => !!o && o !== id);
    if (exclusive.length) (byId.get(id) as Task).exclusive = [...new Set(exclusive)];
  }

  // Traders that a quest opens ("To get access to Jaeger you need to complete the quest
  // [[Introduction]]", or a reward "Unlocks [[Jaeger]] as trader"): their quests wait for it.
  const opens = new Map<string, { taskId: string; status: 'complete' | 'active' }>();
  for (const page of wiki.traders) {
    const taskId = page.unlock && byTitle.get(title(page.unlock.quest));
    // Only traders that give quests; looking a trader up by its page would add it to the list.
    const trader = traderByKey.get(looseKey(page.title))?.id;
    if (taskId && trader && page.unlock) opens.set(trader, { taskId, status: page.unlock.status });
  }
  for (const task of tasks) for (const tr of task.rewards.traders) if (!opens.has(tr.id)) opens.set(tr.id, { taskId: task.id, status: 'complete' });
  // What a quest needs first: quests that must be done, and quests that must at least be accepted.
  // A quest's own requirements are worked out before it, so a trader's later quests get the opening
  // quest through the earlier ones, and only the first ones name it.
  type Needed = { done: Set<string>; started: Set<string> };
  const neededBy = new Map<string, Needed>();
  const needed = (task: Task): Needed => {
    const known = neededBy.get(task.id);
    if (known) return known;
    const result: Needed = { done: new Set(), started: new Set() };
    neededBy.set(task.id, result); // a requirement cycle stops here
    const add = (other: Task, done: boolean) => {
      const its = needed(other);
      for (const id of its.done) result.done.add(id);
      for (const id of its.started) result.started.add(id);
      result.started.add(other.id);
      if (done) result.done.add(other.id);
    };
    for (const req of task.requires) {
      const other = byId.get(req.taskId);
      if (other) add(other, req.status.every((s) => s === 'complete'));
    }
    // One of several quests done: what each of them is or needs.
    const any = task.notes?.find((n) => n.kind === 'previousAny' && n.taskIds?.length && n.taskIds.length === n.quests?.length);
    const alternatives = (any?.taskIds ?? []).map((id) => byId.get(id)).filter((t): t is Task => !!t);
    if (alternatives.length && alternatives.length === any?.taskIds?.length) {
      const each = alternatives.map((alt) => ({ done: new Set([...needed(alt).done, alt.id]), started: new Set([...needed(alt).started, alt.id]) }));
      for (const id of each[0].done) if (each.every((n) => n.done.has(id))) result.done.add(id);
      for (const id of each[0].started) if (each.every((n) => n.started.has(id))) result.started.add(id);
    }
    const open = opens.get(task.traderId);
    const opener = open && byId.get(open.taskId);
    if (!open || !opener || opener === task || needed(opener).started.has(task.id)) return result;
    if (!(open.status === 'complete' ? result.done : result.started).has(opener.id)) {
      task.requires.push({ taskId: opener.id, status: [open.status] });
      add(opener, open.status === 'complete');
    }
    return result;
  };
  for (const task of tasks) needed(task);

  // Kappa: the Collector and every quest it needs first, per the wiki. Of either-or quests none
  // is needed in particular.
  const chain = (start: string, seen = new Set<string>()) => {
    const quest = wiki.quests.get(title(start));
    if (!quest || seen.has(title(start))) return seen;
    seen.add(title(start));
    const previous = forMode(quest).previous;
    if (!(quest.previousAny && previous.length > 1)) for (const p of previous) chain(p, seen);
    return seen;
  };
  const kappa = new Set([...chain('Collector')].map((key) => byTitle.get(key)).filter((id): id is string => !!id));
  for (const task of tasks) if (kappa.has(task.id)) task.kappa = true;
  // Lightkeeper: the quests before his first quest, whose chain holds the quest his page says the
  // way to him starts with.
  const start = wiki.lightkeeperStart ? title(wiki.lightkeeperStart) : undefined;
  const hisQuests = [...wiki.quests.values()].filter((q) => looseKey(q.trader ?? '') === 'lightkeeper');
  const his = new Set(hisQuests.map((q) => title(q.title)));
  const before = new Set<string>();
  for (const quest of hisQuests) {
    const needed = chain(quest.title);
    if (!start || !needed.has(start) || forMode(quest).previous.some((p) => his.has(title(p)))) continue;
    for (const key of needed) if (!his.has(key)) before.add(key);
  }
  for (const task of tasks) if ([...before].some((key) => byTitle.get(key) === task.id)) task.lightkeeper = true;

  // 2. Hideout.
  const stationNames = (wiki.hideout?.stations ?? []).filter((s) => !s.limited);
  const stationId = (name: string) =>
    (stationNames.find((s) => looseKey(s.name) === looseKey(name)) ?? stationNames.find((s) => sameName(s.name, name)))?.name;
  const noFir = mode === 'seasonal' && !!wiki.hideout?.seasonalNoFoundInRaid;
  const hideout: HideoutStation[] = stationNames.map((station) => {
    const out: HideoutStation = {
      id: slug(station.name),
      name: station.name,
      levels: station.levels.map((level) => ({
        level: level.level,
        constructionTime: level.time ?? 0,
        items: level.items.map((i) => ({ item: item(i.title), count: i.count, foundInRaid: i.foundInRaid && !noFir })),
        stations: [
          // The wiki's table leaves out the level before, which every level needs.
          ...(level.level > 1 && station.levels.some((l) => l.level === level.level - 1) && !level.stations.some((s) => stationId(s.name) === station.name)
            ? [{ stationId: slug(station.name), level: level.level - 1 }]
            : []),
          ...level.stations.flatMap((s) => {
            const name = stationId(s.name);
            return name ? [{ stationId: slug(name), level: s.level }] : [];
          }),
        ],
        skills: level.levels.filter((l) => !isTrader(l.name)).map((l) => ({ name: l.name, level: l.level })),
        traders: level.levels.flatMap((l) => {
          const id = isTrader(l.name) ? traderId(l.name, true) : undefined;
          return id ? [{ traderId: id, level: l.level }] : [];
        }),
      })),
    };
    const image = imageUrl(station.image, 96);
    if (image) out.image = image;
    return out;
  });

  // 3. Maps.
  const exit = (e: WikiExit): MapExit => {
    const out: MapExit = { name: e.name };
    if (e.requirements) out.requirement = e.requirements;
    if (e.notes) out.note = e.notes;
    if (!e.always) out.always = false;
    if (e.singleUse) out.singleUse = true;
    const image = imageUrl(e.image, 320);
    if (image) out.image = image;
    return out;
  };
  const maps: GameMap[] = locations.map((location: WikiLocation) => {
    const map: GameMap = {
      id: slug(location.title),
      name: location.title,
      wiki: pageUrl(WIKI_BASE, location.title),
      // The wiki gives no spawn chances.
      bosses: location.bosses.map((b) => ({
        name: b.name,
        ...(b.followers && !/^none$/i.test(b.followers) ? { followers: b.followers } : {}),
        ...(b.location ? { location: b.location } : {}),
      })),
      extracts: location.extracts.map((e) => ({ ...exit(e), faction: e.faction === 'all' ? 'shared' : e.faction })),
      transits: location.transits.map((t) => {
        const target = /^transit to\s+(.+)$/i.exec(t.name)?.[1];
        return { ...exit(t), toMapId: target ? (mapIdOf(target) ?? null) : null };
      }),
      keys: location.keys.map((k) => ({ ...item(k.title, k.icon), ...(k.quest ? { quest: true } : {}) })),
      pictures: location.pictures.flatMap((p) => {
        const url = imageUrl(p.file);
        return url ? [{ title: p.title, url, thumb: thumb(url, 480) }] : [];
      }),
    };
    if (location.description) map.description = location.description;
    if (location.duration !== undefined) map.raidDuration = location.duration;
    if (location.players) map.players = location.players;
    const interactive = wiki.interactiveMaps.get(titleKey(location.title));
    if (interactive) {
      const count = (re: RegExp) => Object.entries(interactive.counts).reduce((n, [name, c]) => (re.test(name) ? n + c : n), 0);
      map.interactive = { url: pageUrl(WIKI_BASE, `Map:${location.title}`), locked: count(/^locked/i), caches: count(/^cache$/i) };
    }
    if (mode === 'seasonal' && location.seasonal.length) map.notes = location.seasonal.map((text) => ({ kind: 'seasonalChange', text }));
    return map;
  });

  // Traders in the game's order.
  const order = (t: Trader) => {
    const i = TRADER_ORDER.indexOf(looseKey(t.name));
    return i < 0 ? TRADER_ORDER.length : i;
  };
  const traders = [...traderByKey.values()].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'en'));

  const iconCount = [...items.values()].filter((i) => i.icon).length;
  return {
    meta: {
      mode,
      fetchedAt: wiki.fetchedAt,
      source,
      lang: 'en',
      counts: { tasks: tasks.length, traders: traders.length, stations: hideout.length, maps: maps.length },
      parts: {
        quests: tasks.length ? `ok, ${tasks.length} quests, ${events.length} events` : 'failed: no quests',
        hideout: hideout.length ? 'ok' : 'failed: no hideout page',
        maps: maps.length ? 'ok' : 'failed: no location pages',
        items: `ok, ${items.size} items, ${iconCount} with pictures`,
      },
    },
    tasks,
    traders,
    hideout,
    maps,
    events,
  };
}
