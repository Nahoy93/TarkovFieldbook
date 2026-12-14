/**
 * Readers for the wiki's location, hideout, trader and item pages. Like the quest readers they
 * work on the page source, so a changed layout shows up as missing values, never as an exception.
 */
import type { WikiPage } from './wiki-pages.ts';
import { bullets, looseKey, plainText, sectionBody, sections, tables, templateCalls, templateParams, wikiLinks } from './wikitext.ts';

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;

/** The file of "[[File:Name.png|…]]" or of a bare "Name.png" value. */
export function fileName(value = ''): string | undefined {
  const link = /\[\[\s*(?:file|image)\s*:\s*([^|\]]+)/i.exec(value);
  const name = (link ? link[1] : plainText(value)).replace(/_/g, ' ').trim();
  return name && IMAGE.test(name) ? name : undefined;
}

/** Every file a block of wikitext shows, in page order. */
export function filesIn(value = ''): string[] {
  const out: string[] = [];
  for (const match of value.matchAll(/\[\[\s*(?:file|image)\s*:\s*([^|\]]+)/gi)) {
    const name = match[1].replace(/_/g, ' ').trim();
    if (IMAGE.test(name) && !out.includes(name)) out.push(name);
  }
  return out;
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

/** The day value of an infobox field that has both ("Day: 20 minutes<br/>Night: 25 minutes"). */
export function dayValue(value = ''): string {
  const day = /day:\s*([\s\S]*?)(?:<br\s*\/?>|night:|$)/i.exec(value);
  return day ? day[1].trim() : value;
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

/**
 * The rows of a table that has a header row, as records by header name (lowercased, plain text).
 * The header row is the first row with a cell that matches `header`.
 */
export function headedRows(table: string[][], header: RegExp): Record<string, string>[] {
  const index = table.findIndex((row) => row.some((cell) => header.test(plainText(cell))));
  if (index < 0) return [];
  const names = table[index].map((cell) => plainText(cell).toLowerCase());
  return table
    .slice(index + 1)
    .filter((row) => row.length >= Math.min(2, names.length))
    .map((row) => Object.fromEntries(names.map((name, i) => [name, row[i] ?? ''])));
}

/** The first table of a section that has a header cell matching `header`, as records. */
const sectionTable = (text: string, heading: RegExp, header: RegExp) => {
  for (const table of tables(sectionBody(text, heading))) {
    const rows = headedRows(table, header);
    if (rows.length) return rows;
  }
  return [];
};

/** One line of a table cell; see `said`. */
const saidLine = (value: string) => {
  const money = value.replace(/\[\[\s*(?:file|image)\s*:\s*(\d[\d,. ]*\s*(?:roubles|dollars|euros))\.\w+[^\]]*\]\]/gi, '$1');
  // An icon that links to an item names it, unless the cell also names it in text.
  const icons = money.replace(/\[\[\s*(?:file|image)\s*:[^\]]*?\|\s*link\s*=\s*([^|\]]+)[^\]]*\]\]/gi, (_whole, target: string) =>
    wikiLinks(money).some((l) => l.toLowerCase() === target.trim().toLowerCase()) ? '' : ` ${target.trim()} `,
  );
  const plain = plainText(icons);
  return plain && !/^[-–—]$/.test(plain) ? plain : undefined;
};

/**
 * A table cell as text: "-" or "–" says nothing, a money picture ("[[File:5000 Roubles.png]]") reads
 * as its amount, and the cell's lines are kept apart with "; ", or a space after one that ends in a
 * colon or a full stop. A line that repeats another (an icon and its name) is said once.
 */
const said = (value = '') => {
  const lines = [
    ...new Set(
      value
        .split(/<br\s*\/?>|\n/i)
        .map(saidLine)
        .filter((line): line is string => !!line),
    ),
  ];
  return lines.length ? lines.reduce((text, line) => `${text}${/[:.!?]$/.test(text) ? ' ' : '; '}${line}`) : undefined;
};

const CHECK = /✔|✓|&#10004;/;
const CROSS = /✘|✗|&#10008;/;

/** An extract or a transit as a location page's table describes it. Texts are the wiki's (English). */
export interface WikiExit {
  name: string;
  faction: 'pmc' | 'scav' | 'all';
  /** False when the table marks it as not always open for someone (✘). */
  always: boolean;
  singleUse: boolean;
  requirements?: string;
  notes?: string;
  /** A picture of the place. */
  image?: string;
}

/** What a location page on the wiki says about the map. */
export interface WikiLocation {
  title: string;
  description?: string;
  /** Raid time in minutes. */
  duration?: number;
  players?: string;
  /** "enemies" in the infobox (Scavs, bosses, Cultists, ...). */
  enemies: string[];
  bosses: { name: string; followers?: string; location?: string }[];
  extracts: WikiExit[];
  transits: WikiExit[];
  /** The "Usable Keys" (or "Key Items") table; `quest` when a quest needs the key. */
  keys: { title: string; icon?: string; quest: boolean }[];
  /** Pictures of the "Maps" section, by subsection heading ("3D Map", "Ingame Map"). */
  pictures: { title: string; file: string }[];
  /** How the location differs in the seasonal mode ("{{Seasonal change|...}}"). */
  seasonal: string[];
}

function exits(text: string, heading: RegExp): WikiExit[] {
  return sectionTable(text, heading, /^name$/i)
    .map((row) => {
      const faction = plainText(row.faction ?? '').toLowerCase();
      const open = row['always available'] ?? '';
      return {
        name: plainText((row.name ?? '').split(/<br\s*\/?>/i)[0]),
        faction: faction.startsWith('pmc') ? 'pmc' : faction.startsWith('scav') ? 'scav' : 'all',
        always: !CROSS.test(open) || !open,
        singleUse: CHECK.test(row['single-use'] ?? ''),
        requirements: said(row.requirements),
        notes: said(row.notes),
        image: fileName(row.extraction ?? row.transit ?? ''),
      } satisfies WikiExit;
    })
    .filter((e) => e.name);
}

export function parseLocation(page: WikiPage): WikiLocation {
  const box = templateParams(page.text, 'Infobox location') ?? {};
  // Factory's page gives day and night values; the page title is the day map.
  const duration = /(\d+)\s*min/i.exec(plainText(dayValue(box.duration)));
  const description = said(sectionBody(page.text, /^description$/i)?.split(/\n\s*\n/)[0]);
  const keyRows = [...sectionTable(page.text, /keys|key items/i, /^(key name|name)$/i)];
  const pictures: WikiLocation['pictures'] = [];
  const all = sections(page.text);
  const mapsAt = all.findIndex((s) => s.level === 2 && /^maps?$/i.test(s.heading));
  if (mapsAt >= 0) {
    for (const s of all.slice(mapsAt + 1)) {
      if (s.level <= 2) break;
      const file = filesIn(s.body).find((f) => !/^fs\.png$/i.test(f));
      if (file) pictures.push({ title: s.heading, file });
    }
  }
  return {
    title: page.title,
    description,
    duration: duration ? Number(duration[1]) : undefined,
    players: said(dayValue(box.players)),
    enemies: wikiLinks(box.enemies),
    bosses: sectionTable(page.text, /^boss(?:es)?$/i, /^name$/i)
      .map((row) => ({
        name: wikiLinks(row.name)[0] ?? plainText(row.name),
        followers: said(row.followers?.replace(/<br\s*\/?>/gi, ', ')),
        location: said(row.location?.replace(/<br\s*\/?>/gi, '; ')),
      }))
      .filter((b) => b.name),
    extracts: exits(page.text, /^extract/i),
    transits: exits(page.text, /^transits?$/i),
    keys: keyRows
      .map((row) => {
        const cell = row['key name'] ?? row.name ?? '';
        return { title: wikiLinks(cell)[0] ?? plainText(cell), icon: fileName(row.icon), quest: CHECK.test(row['used in quest'] ?? '') };
      })
      .filter((k) => k.title),
    pictures,
    seasonal: templateCalls(page.text, 'Seasonal change')
      .map((c) => plainText(c['1'] ?? ''))
      .filter(Boolean),
  };
}

export interface WikiStationLevel {
  level: number;
  /** `title` is the item's page, `name` the text the table shows. */
  items: { title: string; count: number; foundInRaid: boolean }[];
  stations: { name: string; level: number }[];
  /** Trader loyalty levels or skills ("Level 2 [[Health]]"); which one is decided against the trader names. */
  levels: { name: string; level: number }[];
  /** Requirement lines that fit none of the above (an edition, a new wording). */
  other: string[];
  /** Construction time in seconds. */
  time?: number;
}

export interface WikiStation {
  name: string;
  /** The module's picture on the page's tabs. */
  image?: string;
  /** "Only appears in the Hideout for a limited time" (the Christmas Tree). */
  limited: boolean;
  levels: WikiStationLevel[];
}

export interface WikiHideout {
  stations: WikiStation[];
  /** "{{Seasonal change|no items ... need to be found in raid}}" on the Modules section. */
  seasonalNoFoundInRaid: boolean;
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
      title: item[2].split('#')[0].replace(/_/g, ' ').trim(),
      count: Number(item[1].replace(/[,.]/g, '')),
      foundInRaid: /found\b.*\bin raid/i.test(plainText(item[4])),
    });
  } else if (plainText(line)) level.other.push(plainText(line));
}

export function parseHideout(page: WikiPage): WikiHideout {
  const modules = sectionBody(page.text, /^modules$/i) ?? '';
  // The tabs above the tables show each module's picture next to its name.
  const images = new Map<string, string>();
  for (const match of modules.matchAll(/\[\[\s*file\s*:\s*([^|\]]+)[^\]]*\]\]\s*([^<\n]+?)\s*<\/div>/gi)) {
    images.set(looseKey(match[2]), match[1].trim());
  }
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
    const limited = /limited time|only (?:appears|available) during/i.test(plainText(title));
    if (name && levels.length) stations.push({ name, image: images.get(looseKey(name)), limited, levels });
  }
  const seasonalNoFoundInRaid = templateCalls(modules, 'Seasonal change').some((c) =>
    /found in raid/i.test(plainText(c['1'] ?? '')),
  );
  return { stations, seasonalNoFoundInRaid };
}

/** A trader page: its picture and loyalty levels. */
export interface WikiTrader {
  title: string;
  image?: string;
  levels: { level: number; playerLevel?: number; reputation?: number; commerce?: number }[];
  /** "To get access to Jaeger you need to complete the quest [[Introduction]]": the quest, and whether it must be done or only accepted. */
  unlock?: { quest: string; status: 'complete' | 'active' };
}

const amount = (value = '') => {
  const match = /-?\d[\d,]*(?:\.\d+)?/.exec(plainText(value).replace(/\s(?=\d{3}\b)/g, ''));
  return match ? Number(match[0].replace(/,/g, '')) : undefined;
};

/** The first infobox of a page ("{{Infobox trader", "{{Infobox item", ...), with its name. */
export function firstInfobox(text: string): { name: string; params: Record<string, string> } | null {
  const match = /\{\{\s*(Infobox[^|}\n]*)/i.exec(text);
  if (!match) return null;
  const name = match[1].trim();
  const params = templateParams(text, name);
  return params ? { name, params } : null;
}

/**
 * A trader page: the "Loyalty Level Requirements" table ("Lvl 2 | 6 | 0.70": loyalty level, PMC
 * level, reputation). Level 1, where every trader starts, is not in the table.
 */
export function parseTrader(page: WikiPage): WikiTrader {
  const box = firstInfobox(page.text)?.params ?? {};
  const levels: WikiTrader['levels'] = [];
  for (const table of tables(sectionBody(page.text, /loyalty/i) ?? page.text)) {
    const rows = headedRows(table, /\brep(?:utation)?\b|standing/i);
    for (const row of rows) {
      const cells = Object.entries(row);
      const level = amount(cells[0]?.[1]);
      if (level === undefined || level < 2 || level > 10) continue;
      const pick = (re: RegExp) => cells.slice(1).find(([name]) => re.test(name))?.[1];
      const entry: WikiTrader['levels'][number] = { level };
      const playerLevel = amount(pick(/\b(?:lvl|level|player|pmc)\b/));
      const reputation = amount(pick(/\brep(?:utation)?\b|standing/));
      const commerce = amount(pick(/sales|spent|commerce|money/));
      if (playerLevel !== undefined) entry.playerLevel = playerLevel;
      if (reputation !== undefined) entry.reputation = reputation;
      if (commerce !== undefined) entry.commerce = commerce;
      levels.push(entry);
    }
    if (levels.length) break;
  }
  // Level 1 needs nothing; traders without loyalty levels (Lightkeeper) have only that one.
  levels.unshift({ level: 1 });
  const image = fileName(box.image ?? '');
  const unlock = /to get access to\b[^.\n]*?\byou need to (complete|accept) the quest\s*\[\[([^\]|#]+)/i.exec(page.text);
  return {
    title: page.title,
    ...(image ? { image } : {}),
    levels,
    ...(unlock ? { unlock: { quest: unlock[2].trim(), status: /^accept/i.test(unlock[1]) ? ('active' as const) : ('complete' as const) } } : {}),
  };
}

/** An item page: what the app needs of it. */
export interface WikiItem {
  title: string;
  /** The small inventory picture where the page has one, otherwise its main picture. */
  icon?: string;
  categories: string[];
  /** Where the page says it is found (its "Location" section): containers and places, the wiki's names. */
  found?: string[];
}

/**
 * The lines of an item page's "Location" section: a container's page ("*[[PC block]]", "* In
 * [[Medcase]]s") or a place in words ("*[[Reshala]] and his guards").
 */
export function foundIn(text: string): string[] {
  const out: string[] = [];
  for (const b of bullets(sectionBody(text, /^locations?$/i))) {
    const one = /^(?:(?:in|on)\s+(?:the\s+)?)?\[\[([^\]|]+)(?:\|[^\]]*)?\]\](?:e?s)?\.?$/i.exec(b.text);
    const name = one ? one[1].replace(/_/g, ' ').trim() : plainText(b.text).replace(/^(?:in|on)\s+/i, '');
    const nice = name.charAt(0).toUpperCase() + name.slice(1);
    if (nice && !out.includes(nice)) out.push(nice);
  }
  return out;
}

export function parseItem(page: WikiPage): WikiItem | null {
  const box = firstInfobox(page.text);
  if (!box || /^infobox\s+(?:quest|location|trader|character|boss|enemy|skill|achievement)/i.test(box.name)) return null;
  const { params } = box;
  const icon = fileName(params.icon ?? '') ?? fileName(params.image ?? '') ?? fileName(params.grid ?? '');
  const found = foundIn(page.text);
  return { title: page.title, ...(icon ? { icon } : {}), categories: page.categories, ...(found.length ? { found } : {}) };
}

/** What a marker of the wiki's interactive maps shows, told by its category's name and icon. */
export type WikiMarkerKind =
  | 'exit'
  | 'scavExit'
  | 'transit'
  | 'pmcSpawn'
  | 'scavSpawn'
  | 'sniper'
  | 'boss'
  | 'cultist'
  | 'raider'
  | 'locked'
  | 'key'
  | 'keycard'
  | 'cache'
  | 'loot'
  | 'quest'
  | 'switch'
  | 'gun'
  | 'container';

export interface WikiMarker {
  kind: WikiMarkerKind;
  /** The category's name on the wiki ("Weapon Box", "Locked"). */
  category: string;
  /** From the left and the top edge of the map's picture, in the map's units (the picture's pixels). */
  x: number;
  y: number;
  title: string;
  /** The description as plain text, a line per line. */
  text?: string;
  /** Pages the description links to: the key a lock needs ("Requires: [[Unknown key]]"), the boss … */
  links: string[];
  /** The first picture of the description. */
  image?: string;
}

/** An interactive map page ("Map:Customs", JSON): its base picture, its size and its markers. */
export interface WikiInteractiveMap {
  image?: string;
  /** The map's units: its base picture's width and height. */
  width: number;
  height: number;
  /** Marker count by category name ("Locked", "Cache", "Key Spawn", ...); names that repeat add up. */
  counts: Record<string, number>;
  markers: WikiMarker[];
}

/**
 * The kind of a category. Names say most ("Transit", "Locked", "Key Spawn"); "PMC" and "Scav" are
 * both an extract and a spawn category, which their icons tell apart ("Interactive map scav
 * extract.png", "… scav spawn.png"). What is left are containers to loot.
 */
export function markerKind(name: string, icon = ''): WikiMarkerKind {
  const n = name.toLowerCase();
  const i = icon.toLowerCase();
  if (/quest item/.test(i)) return 'quest';
  if (/^transit/.test(n)) return 'transit';
  if (/boss/.test(n)) return 'boss';
  if (/cultist/.test(n)) return 'cultist';
  if (/sniper/.test(n)) return 'sniper';
  if (/rogue|raider|black division|ruaf/.test(n)) return 'raider';
  if (/locked/.test(n)) return 'locked';
  if (/keycard/.test(n)) return 'keycard';
  if (/key|gas torch|explosive/.test(n)) return 'key';
  if (/cache/.test(n)) return 'cache';
  if (/loose loot/.test(n)) return 'loot';
  if (/lever|button|switch/.test(n)) return 'switch';
  if (/gun emplacement|stationary/.test(n)) return 'gun';
  if (/^(pmc|scav)$/.test(n) || /extract|spawn/.test(i)) {
    const scav = n === 'scav' || /scav/.test(i);
    if (/spawn/.test(i)) return scav ? 'scavSpawn' : 'pmcSpawn';
    return scav ? 'scavExit' : 'exit';
  }
  return 'container';
}

type Json = Record<string, unknown>;
const isJson = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown) => (typeof value === 'string' ? value : '');

export function parseInteractiveMap(text: string): WikiInteractiveMap | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isJson(json)) return null;
  const categories = (Array.isArray(json.categories) ? json.categories : []).filter(isJson);
  const kinds = new Map(categories.map((c) => [String(c.id), { name: str(c.name), kind: markerKind(str(c.name), str(c.icon)) }]));
  // mapBounds [[0, 0], [width, height]]; positions count from the bottom left corner unless the map says otherwise.
  const bounds = Array.isArray(json.mapBounds) ? json.mapBounds.map((b) => (Array.isArray(b) ? b.map(Number) : [])) : [];
  const yx = str(json.coordinateOrder).toLowerCase() === 'yx';
  const far = bounds[1] ?? [];
  const width = Number((yx ? far[1] : far[0]) ?? 0);
  const height = Number((yx ? far[0] : far[1]) ?? 0);
  const fromBottom = !/^top/i.test(str(json.origin) || 'bottom-left');

  const counts: Record<string, number> = {};
  const markers: WikiMarker[] = [];
  for (const marker of (Array.isArray(json.markers) ? json.markers : []).filter(isJson)) {
    const category = kinds.get(String(marker.categoryId));
    if (!category?.name) continue;
    counts[category.name] = (counts[category.name] ?? 0) + 1;
    const position = Array.isArray(marker.position) ? marker.position.map(Number) : [];
    const [x, y] = yx ? [position[1], position[0]] : [position[0], position[1]];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const popup = isJson(marker.popup) ? marker.popup : {};
    const description = str(popup.description).replace(/<\/?br\s*\/?>/gi, '\n');
    const lines = description
      .split('\n')
      .map((line) => plainText(line))
      .filter(Boolean);
    const image = fileName(description) ?? fileName(str(popup.image));
    markers.push({
      kind: category.kind,
      category: category.name,
      x: Math.round(x * 10) / 10,
      y: Math.round((fromBottom ? height - y : y) * 10) / 10,
      title: plainText(str(popup.title)) || category.name,
      ...(lines.length ? { text: lines.join('\n') } : {}),
      links: wikiLinks(description),
      ...(image ? { image } : {}),
    });
  }
  const image = typeof json.mapImage === 'string' ? fileName(json.mapImage) : undefined;
  return { ...(image ? { image } : {}), width, height, counts, markers };
}
