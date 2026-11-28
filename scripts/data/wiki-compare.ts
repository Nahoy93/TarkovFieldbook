import type { GameMap, HideoutStation, WikiDiff } from '../../src/data/types.ts';
import type { WikiPage } from './wiki-pages.ts';
import { bullets, looseKey, plainText, sectionBody, tables, templateCalls, templateParams, wikiLinks } from './wikitext.ts';

/** What a location page on the wiki says about raids, extracts, bosses and transits. */
export interface WikiLocation {
  title: string;
  /** Raid time in minutes. */
  duration?: number;
  players?: string;
  /** "enemies" in the infobox (Scavs, bosses, Cultists, ...). */
  enemies: string[];
  /** First column of the Bosses table. */
  bosses: string[];
  /** Last column of the Bosses table as plain text (guards, the other Goons). */
  followers: string[];
  extracts: { name: string; faction: 'pmc' | 'scav' | 'all' }[];
  transits: string[];
  /** How the location differs in the seasonal mode ("{{Seasonal change|...}}"). */
  seasonal: string[];
}

/** Rows of the first table in a section, without header rows. */
function sectionRows(text: string, heading: RegExp, header: RegExp): string[][] {
  const table = tables(sectionBody(text, heading)).find((t) => t.length > 0);
  return (table ?? []).filter((row) => row.length > 1 && !row.some((cell) => header.test(plainText(cell))));
}

/** The first line of a cell: "Smugglers' Tunnel<br/>Note: ..." is the extract "Smugglers' Tunnel". */
const firstLine = (cell = '') => plainText(cell.split(/<br\s*\/?>|\n/i)[0]);

export function parseLocation(page: WikiPage): WikiLocation {
  const box = templateParams(page.text, 'Infobox location') ?? {};
  // Factory's page gives day and night values; the page title is the day map.
  const duration = /(\d+)\s*min/i.exec(plainText(dayValue(box.duration)));
  const extractRows = sectionRows(page.text, /^extract/i, /^(extraction|name|faction)$/i);
  const bossRows = sectionRows(page.text, /^bosses$/i, /^(name|image)$/i);
  return {
    title: page.title,
    duration: duration ? Number(duration[1]) : undefined,
    players: plainText(dayValue(box.players)) || undefined,
    enemies: wikiLinks(box.enemies),
    bosses: bossRows.map((row) => wikiLinks(row[0])[0] ?? plainText(row[0])),
    followers: bossRows.flatMap((row) => (row.length >= 5 ? [plainText(row[row.length - 1].replace(/<br\s*\/?>/gi, ', '))] : [])),
    extracts: extractRows
      .map((row) => {
        // Image | Name | Faction | ...; a row without the image cell starts with the name.
        const [name, faction] = /^\[\[(?:file|image):/i.test(row[0]) ? [row[1], row[2]] : [row[0], row[1]];
        const f = plainText(faction).toLowerCase();
        return { name: firstLine(name), faction: f.startsWith('pmc') ? 'pmc' : f.startsWith('scav') ? 'scav' : 'all' } as const;
      })
      .filter((e) => e.name),
    transits: sectionRows(page.text, /^transits?$/i, /^(transit|name|faction)$/i)
      .map((row) => firstLine(/^\[\[(?:file|image):/i.test(row[0]) ? row[1] : row[0]))
      .filter(Boolean),
    seasonal: templateCalls(page.text, 'Seasonal change')
      .map((c) => plainText(c['1'] ?? ''))
      .filter(Boolean),
  };
}

/**
 * Names match when they are equal apart from case, punctuation and plural s, when one is the other
 * plus more words, or when a word is shortened ("Black Div." and "Black Division").
 */
export function sameName(a: string, b: string): boolean {
  const words = (name: string) =>
    looseKey(name.replace(/['’`]/g, ''))
      .split(' ')
      .map((w) => w.replace(/s$/, ''))
      .filter(Boolean);
  const wa = words(a);
  const wb = words(b);
  if (!wa.length || !wb.length) return false;
  const n = Math.min(wa.length, wb.length);
  for (let i = 0; i < n; i++) {
    const [x, y] = wa[i].length <= wb[i].length ? [wa[i], wb[i]] : [wb[i], wa[i]];
    if (x !== y && !(x.length >= 3 && /^[a-z]+$/.test(x) && y.startsWith(x))) return false;
  }
  return true;
}

/** The day value of an infobox field that has both ("Day: 20 minutes<br/>Night: 25 minutes"). */
export function dayValue(value = ''): string {
  const day = /day:\s*([\s\S]*?)(?:<br\s*\/?>|night:|$)/i.exec(value);
  return day ? day[1].trim() : value;
}

const missingFrom = (names: string[], others: string[]) => names.filter((n) => !others.some((o) => sameName(n, o)));
const listText = (names: string[]) => (names.length ? [...new Set(names)].join(', ') : '–');
/** "10-12" from "10–12" or "1-3 (only from own group)"; undefined when the value has no single range ("Level <21: 9-10 Level 21+: 9-12"). */
const playerRange = (value?: string) => {
  const ranges = [...(value ?? '').matchAll(/(\d+)\s*[-–—]\s*(\d+)/g)];
  return ranges.length === 1 ? `${ranges[0][1]}-${ranges[0][2]}` : undefined;
};

/** Differences between a location page and the tarkov.dev map it describes. */
export function compareLocation(map: GameMap, wiki: WikiLocation): WikiDiff[] {
  const diffs: WikiDiff[] = [];
  if (wiki.duration !== undefined && map.raidDuration !== undefined && wiki.duration !== map.raidDuration) {
    diffs.push({ field: 'duration', wiki: `${wiki.duration} min`, tarkovDev: `${map.raidDuration} min` });
  }
  const wikiPlayers = playerRange(wiki.players);
  const tdPlayers = playerRange(map.players);
  if (wikiPlayers && tdPlayers && wikiPlayers !== tdPlayers) {
    diffs.push({ field: 'players', wiki: wikiPlayers, tarkovDev: tdPlayers });
  }

  for (const side of ['pmc', 'scav'] as const) {
    const wikiNames = wiki.extracts.filter((e) => e.faction === side || e.faction === 'all').map((e) => e.name);
    const tdNames = map.extracts.filter((e) => e.faction === side || e.faction === 'shared').map((e) => e.name);
    if (!wikiNames.length || !tdNames.length) continue;
    const onlyWiki = missingFrom(wikiNames, tdNames);
    const onlyTd = missingFrom(tdNames, wikiNames);
    if (onlyWiki.length || onlyTd.length) {
      diffs.push({ field: side === 'pmc' ? 'extractsPmc' : 'extractsScav', wiki: listText(onlyWiki), tarkovDev: listText(onlyTd) });
    }
  }

  // Guards are compared through their boss; named followers (Gus, Basmach, the other Goons) count as bosses.
  const generic = /\b(guard|warrior|follower|sniper|scav|raider|rogue|cultist warrior)s?\b/i;
  const escorts = map.bosses.flatMap((b) => b.escorts ?? []).filter((e) => !generic.test(e));
  const tdBosses = [...new Set([...map.bosses.map((b) => b.name), ...escorts])];
  if (wiki.bosses.length && tdBosses.length) {
    const onlyWiki = missingFrom(wiki.bosses, [...tdBosses, ...map.bosses.flatMap((b) => b.escorts ?? [])]);
    // A boss tarkov.dev has may also be named in the infobox's enemies (Cultists, Rogues) or among the followers.
    const mentioned = (name: string) =>
      wiki.followers.some((text) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
    const onlyTd = missingFrom(tdBosses, [...wiki.bosses, ...wiki.enemies]).filter((name) => !mentioned(name));
    if (onlyWiki.length || onlyTd.length) diffs.push({ field: 'bosses', wiki: listText(onlyWiki), tarkovDev: listText(onlyTd) });
  }

  const tdTransits = map.transits.map((t) => t.name);
  if (wiki.transits.length && tdTransits.length) {
    const onlyWiki = missingFrom(wiki.transits, tdTransits);
    const onlyTd = missingFrom(tdTransits, wiki.transits);
    if (onlyWiki.length || onlyTd.length) diffs.push({ field: 'transits', wiki: listText(onlyWiki), tarkovDev: listText(onlyTd) });
  }
  return diffs;
}

export interface WikiStationLevel {
  level: number;
  items: { name: string; count: number; foundInRaid: boolean }[];
  stations: { name: string; level: number }[];
  /** Trader loyalty levels or skills ("Level 2 [[Health]]"); which one is decided against the trader names. */
  levels: { name: string; level: number }[];
  /** Requirement lines that fit none of the above (an edition, a new wording); traders and skills are then not compared. */
  other: string[];
  /** Construction time in seconds. */
  time?: number;
}

export interface WikiStation {
  name: string;
  levels: WikiStationLevel[];
}

export interface WikiHideout {
  stations: WikiStation[];
  /** "{{Seasonal change|no items ... need to be found in raid}}" on the Modules section. */
  seasonalNoFoundInRaid: boolean;
}

/** "48 hours", "1 hour 30 minutes", "45 min" or "Instant" as seconds. */
export function parseDuration(text: string): number | undefined {
  const plain = plainText(text).toLowerCase();
  if (/instant|none|^-$|^–$/.test(plain)) return 0;
  const unit = (re: RegExp) => Number(re.exec(plain)?.[1] ?? 0);
  const days = unit(/(\d+(?:\.\d+)?)\s*d(?:ay)?s?\b/);
  const hours = unit(/(\d+(?:\.\d+)?)\s*h(?:our|r)?s?\b/);
  const minutes = unit(/(\d+(?:\.\d+)?)\s*m(?:inute|in)?s?\b/);
  const seconds = unit(/(\d+(?:\.\d+)?)\s*s(?:econd|ec)?s?\b/);
  const total = days * 86_400 + hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? Math.round(total) : undefined;
}

const LINK = String.raw`\[\[([^\]|]+)(?:\|([^\]]*))?\]\]`;
const linkName = (target: string, label?: string) =>
  plainText(label ?? target.split('#').pop() ?? target).replace(/\s+skill$/i, '');

function parseRequirement(line: string, level: WikiStationLevel) {
  const station = /^level\s+(\d+)\s+\[\[hideout[^|\]]*\|([^\]]+)\]\]/i.exec(line);
  // "Level 2 [[Prapor]]", "Level 2 [[Character skills#Health|Health]]", "Loyalty level 2 with [[Prapor]]"
  const levelFirst = new RegExp(`^(?:loyalty\\s+)?level\\s+(\\d+)\\s+(?:with\\s+|in\\s+)?${LINK}`, 'i').exec(line);
  // "[[Prapor]] LL2", "[[Prapor]] loyalty level 2", "[[Health]] skill level 2", "[[Health]] level 2"
  const nameFirst = new RegExp(`^${LINK}(?:'s)?\\s+(?:LL\\s*|(?:loyalty\\s+|skill\\s+)?level\\s+)(\\d+)`, 'i').exec(line);
  const item = /^([\d][\d,.]*)\s*(?:x|×)?\s*\[\[([^\]|]+)(?:\|([^\]]*))?\]\](.*)$/i.exec(line);
  if (station) level.stations.push({ name: plainText(station[2]), level: Number(station[1]) });
  else if (levelFirst) level.levels.push({ name: linkName(levelFirst[2], levelFirst[3]), level: Number(levelFirst[1]) });
  else if (nameFirst) level.levels.push({ name: linkName(nameFirst[1], nameFirst[2]), level: Number(nameFirst[3]) });
  else if (item) {
    level.items.push({
      name: plainText(item[3] ?? item[2]),
      count: Number(item[1].replace(/[,.]/g, '')),
      foundInRaid: /found\b.*\bin raid/i.test(plainText(item[4])),
    });
  } else if (plainText(line)) level.other.push(plainText(line));
}

export function parseHideout(page: WikiPage): WikiHideout {
  const modules = sectionBody(page.text, /^modules$/i) ?? '';
  const stations: WikiStation[] = [];
  for (const table of tables(modules)) {
    const title = table[0]?.[0];
    if (!title) continue;
    const name = plainText(title.split(/<br\s*\/?>/i)[0]);
    const levels: WikiStationLevel[] = [];
    for (const row of table.slice(1)) {
      const levelNumber = /^\d+$/.test(plainText(row[0] ?? '')) ? Number(plainText(row[0])) : undefined;
      if (levelNumber === undefined) continue;
      const level: WikiStationLevel = { level: levelNumber, items: [], stations: [], levels: [], other: [], time: parseDuration(row.at(-1) ?? '') };
      // "A Or B" requirement cells (an edition instead of items) keep only the part after the last "Or".
      const cell = (row[1] ?? '').split(/^\s*or\s*$/im).pop() ?? '';
      for (const { depth, text } of bullets(cell)) {
        // "Optional Task:" lines (the Defective Wall) are no requirements.
        if (/^optional\b/i.test(plainText(text))) break;
        if (depth === 1) parseRequirement(text, level);
      }
      levels.push(level);
    }
    if (name && levels.length) stations.push({ name, levels });
  }
  const seasonalNoFoundInRaid = templateCalls(modules, 'Seasonal change').some((c) =>
    /found in raid/i.test(plainText(c['1'] ?? '')),
  );
  return { stations, seasonalNoFoundInRaid };
}

const itemText = (i: { name: string; count: number; foundInRaid?: boolean }) =>
  `${i.count.toLocaleString('en-US')}× ${i.name}${i.foundInRaid ? ' (FIR)' : ''}`;
const hours = (seconds: number) =>
  seconds % 3600 === 0 ? `${seconds / 3600} h` : seconds >= 3600 ? `${(seconds / 3600).toFixed(1)} h` : `${Math.round(seconds / 60)} min`;

/** Differences between the wiki's table for one station and tarkov.dev's levels. */
export function compareStation(
  station: HideoutStation,
  wiki: WikiStation,
  names: { station: (id: string) => string; traders: { id: string; name: string }[] },
): { level: number; diffs: WikiDiff[] }[] {
  const traderName = (id: string) => names.traders.find((t) => t.id === id)?.name ?? id;
  const isTrader = (name: string) => names.traders.some((t) => looseKey(t.name) === looseKey(name));
  const out: { level: number; diffs: WikiDiff[] }[] = [];
  for (const level of station.levels) {
    const w = wiki.levels.find((l) => l.level === level.level);
    if (!w) continue;
    const diffs: WikiDiff[] = [];
    const compareNames = (field: string, wikiNames: string[], tdNames: string[]) => {
      const onlyWiki = missingFrom(wikiNames, tdNames);
      const onlyTd = missingFrom(tdNames, wikiNames);
      if (onlyWiki.length || onlyTd.length) diffs.push({ field, wiki: listText(onlyWiki), tarkovDev: listText(onlyTd) });
    };

    const tdItems = level.items.map((i) => ({ name: i.item.name, count: i.count, foundInRaid: !!i.foundInRaid }));
    const same = (a: (typeof tdItems)[number], b: (typeof w.items)[number]) =>
      sameName(a.name, b.name) && a.count === b.count && a.foundInRaid === b.foundInRaid;
    const onlyWiki = w.items.filter((i) => !tdItems.some((t) => same(t, i)));
    const onlyTd = tdItems.filter((t) => !w.items.some((i) => same(t, i)));
    if (w.items.length && (onlyWiki.length || onlyTd.length)) {
      diffs.push({ field: 'items', wiki: listText(onlyWiki.map(itemText)), tarkovDev: listText(onlyTd.map(itemText)) });
    }

    if (w.time !== undefined && w.time > 0 && level.constructionTime > 0 && Math.abs(w.time - level.constructionTime) > 60) {
      diffs.push({ field: 'time', wiki: hours(w.time), tarkovDev: hours(level.constructionTime) });
    }

    // tarkov.dev also lists the station's own previous level, which the wiki leaves out.
    compareNames(
      'stations',
      w.stations.map((s) => `${s.name} ${s.level}`),
      level.stations.filter((s) => s.stationId !== station.id).map((s) => `${names.station(s.stationId)} ${s.level}`),
    );
    // A line the reader did not understand may be the trader or skill requirement, so those are only compared without one.
    if (!w.other.length) {
      compareNames(
        'traders',
        w.levels.filter((l) => isTrader(l.name)).map((l) => `${l.name} LL${l.level}`),
        level.traders.map((t) => `${traderName(t.traderId)} LL${t.level}`),
      );
      compareNames(
        'skills',
        w.levels.filter((l) => !isTrader(l.name)).map((l) => `${l.name} ${l.level}`),
        level.skills.map((s) => `${s.name} ${s.level}`),
      );
    }

    if (diffs.length) out.push({ level: level.level, diffs });
  }
  return out;
}
