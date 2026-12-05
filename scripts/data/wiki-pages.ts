import type { WikiNote } from '../../src/data/types.ts';
import { weaponBuilds, type WikiWeaponBuild } from './wiki-gunsmith.ts';
import { fileName, headedRows } from './wiki-places.ts';
import { bullets, parseDate, plainText, sectionBody, sections, tables, templateCalls, templateParams, titleKey, wikiLinks } from './wikitext.ts';

/** A wiki page as the API returns it. */
export interface WikiPage {
  title: string;
  text: string;
  categories: string[];
}

/** What a quest page on the wiki says. Texts are the wiki's (English). */
export interface WikiQuest {
  title: string;
  /** "Historical content": removed from the game or replaced. */
  removed: boolean;
  /** "Event content". */
  event: boolean;
  /** A quest of Escape from Tarkov Arena, the separate game ("is a Quest in ''[[Escape from Tarkov Arena]]''"). */
  arena: boolean;
  /** Only in the seasonal PvP mode ("Must be playing in the Seasonal mode"). */
  seasonal: boolean;
  trader?: string;
  locations: string[];
  /** Loyalty tier ("LL requirement"). */
  tier?: number;
  /** Completed quests of the tier needed ("LL quests"). */
  tierQuests?: number;
  /** PMC level, from the infobox or a "Must be level N" requirement. */
  level?: number;
  /** PMC level in PvE, where the infobox gives one per mode ("PvP: 30<br/>PvE: 20"); otherwise `level`. */
  levelPve?: number;
  /** "Reach Loyalty Level N with [[Trader]]" requirements. */
  loyalty: { trader: string; level: number }[];
  /** "Reach 0.2 reputation with [[Trader]]" requirements; Scav karma is Fence's reputation. */
  reputation: { trader: string; value: number; compare?: string }[];
  /** Quests the seasonal mode skips ("follows directly after X without completing [[Y]]"). */
  seasonalSkips: string[];
  previous: string[];
  /**
   * "Accept [[X]]" or "Fail [[X]]" in the infobox: the status of X that unlocks the quest, by title
   * key. Other previous quests must be completed.
   */
  previousStatus: Record<string, 'active' | 'failed'>;
  /** The previous quests are alternatives ("A or B or C"): one of them unlocks the quest, usually through a counter. */
  previousAny: boolean;
  /** "[[Key Partner]] (+6hr)": how long after a previous quest the quest comes, in minutes, by title key. */
  previousDelay: Record<string, Wait>;
  /**
   * The other quests a "{{Multiple choice}}" note names ("either spare Sanitar and complete this
   * quest, or kill him and complete [[X]]"); a choice only where X's note names this quest too.
   */
  choices: string[];
  /** "{{Seasonal change|this quest cannot be obtained.}}" */
  seasonalUnavailable: boolean;
  /** Old pages still have "reqkappa"; current pages leave it out. */
  kappa?: boolean;
  /** "This quest is only obtainable by USEC PMCs." */
  faction?: 'usec' | 'bear';
  /** Requirements the data cannot check, and how the quest differs in the seasonal mode. */
  notes: WikiNote[];
  /** `sub` marks a "**" line under the objective before it. */
  objectives: WikiObjective[];
  /** The "Related Quest Items" table of the guide. */
  items: WikiQuestItem[];
  /** Top-level reward lines (raw wikitext). */
  rewards: string[];
  /** The guide's pictures: where to go and what to look for. */
  pictures: WikiPicture[];
  /** Gunsmith quests: the weapons to modify, their specifications and the guide's example builds. */
  weapons: WikiWeaponBuild[];
}

/** A wait in minutes: `min`, or between `min` and `max`. */
export interface Wait {
  min: number;
  max?: number;
}

/** A picture of a quest page's guide. Captions are the wiki's (English, plain text). */
export interface WikiPicture {
  file: string;
  caption?: string;
  /** The guide's subsection it is in ("Customs", "First spawn"). */
  section?: string;
}

/** An objective line. Texts are the wiki's (English). */
export interface WikiObjective {
  text: string;
  optional: boolean;
  sub?: boolean;
  /** Pages the line links to, in order (items, maps, enemies); without "Found in raid". */
  links: string[];
  /** The line asks for something found in raid. ("In one raid" is no such mark.) */
  foundInRaid: boolean;
  /** The number before the first link ("Hand over 5 [[Salewa first aid kit]]s"). */
  count?: number;
}

/** A row of a quest's "Related Quest Items" table. */
export interface WikiQuestItem {
  /** The item's page. */
  title: string;
  icon?: string;
  count?: number;
  /** "Handover item", "Required", "Item to stash", ... */
  requirement: string;
  foundInRaid?: boolean;
  /** What the item is for, such as the room a key opens. */
  notes?: string;
}

const FOUND_IN_RAID = /^found in raid$/i;

/** The last number before the first link that is no "Found in raid" link. */
function countBeforeLink(text: string): { count?: number } {
  const at = text.search(/\[\[(?!\s*found in raid\b)/i);
  const numbers = [...plainText(at >= 0 ? text.slice(0, at) : '').matchAll(/\d[\d,]*/g)];
  const last = numbers.at(-1);
  return last ? { count: Number(last[0].replace(/,/g, '')) } : {};
}

/** Whether an objective or table cell marks an item as found in raid. */
export const foundInRaid = (text: string) =>
  wikiLinks(text).some((l) => FOUND_IN_RAID.test(l)) || /\bfound\b[^.;:]*\bin raid\b/i.test(plainText(text));

/** The "Related Quest Items" tables of a quest page. */
export function questItems(text: string): WikiQuestItem[] {
  const out: WikiQuestItem[] = [];
  for (const table of tables(text)) {
    if (!table.some((row) => row.some((cell) => /related quest items/i.test(plainText(cell))))) continue;
    for (const row of headedRows(table, /^item name$/i)) {
      const cell = row['item name'] ?? '';
      const title = wikiLinks(cell)[0] ?? plainText(cell);
      if (!title) continue;
      const amount = /\d[\d,]*/.exec(plainText(row.amount ?? ''));
      const fir = row['find in raid'];
      const notes = plainText(row.notes ?? '');
      out.push({
        title,
        icon: fileName(row.icon),
        count: amount ? Number(amount[0].replace(/,/g, '')) : undefined,
        requirement: plainText(row.requirement ?? ''),
        foundInRaid: fir === undefined ? undefined : /yes|✔/i.test(fir),
        ...(notes ? { notes } : {}),
      });
    }
  }
  return out;
}

const number = (value?: string) => {
  const match = /\d+/.exec(plainText(value ?? ''));
  return match ? Number(match[0]) : undefined;
};

/** "PvP: 30<br/>PvE: 20": the number for one game mode; a value without modes is the same for both. */
const modeNumber = (value: string | undefined, mode: 'pvp' | 'pve') => {
  const own = new RegExp(`\\b${mode}\\s*:\\s*(\\d+)`, 'i').exec(plainText(value ?? ''));
  return own ? Number(own[1]) : number(value);
};

/** The status of X that "Accept [[X]]" or "Fail [[X]]" lines of the infobox's previous quests ask for. */
function previousStatus(value = ''): Record<string, 'active' | 'failed'> {
  const status: Record<string, 'active' | 'failed'> = {};
  for (const line of value.split(/<br\s*\/?>|\n/i)) {
    const word = /^(accept|fail)\b/i.exec(plainText(line))?.[1].toLowerCase();
    if (word) for (const title of wikiLinks(line)) status[titleKey(title)] = word === 'accept' ? 'active' : 'failed';
  }
  return status;
}

/** "[[X]] (+6hr)", "[[Y]] (+10-15min)": the wait after X or Y that lines of the infobox's previous quests give. */
function previousDelay(value = ''): Record<string, Wait> {
  const delay: Record<string, Wait> = {};
  for (const line of value.split(/<br\s*\/?>|\n/i)) {
    const wait = /\(\s*\+\s*(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(h|hrs?|hours?|m|mins?|minutes?)\s*\)/i.exec(plainText(line));
    if (!wait) continue;
    const unit = /^h/i.test(wait[3]) ? 60 : 1;
    const value: Wait = { min: Number(wait[1]) * unit, ...(wait[2] ? { max: Number(wait[2]) * unit } : {}) };
    for (const title of wikiLinks(line)) delay[titleKey(title)] = value;
  }
  return delay;
}

/** The parameters of the quest infobox, or null for a page that is no quest page. */
export const questInfobox = (text: string) => templateParams(text, 'Infobox quest');

const ARENA_GAME = /is an?\s+\[\[[^\]]*\]\]\s+(?:in|for)\s+''\s*\[\[\s*Escape from Tarkov:?\s+Arena\s*(?:\||\]\])/i;
const KARMA_COMPARE: Record<string, string> = { 'at least': '>=', 'at most': '<=', below: '<', 'less than': '<', above: '>', 'more than': '>' };

export function parseQuest(page: WikiPage): WikiQuest {
  const box = questInfobox(page.text) ?? {};
  // A "previous" that links back to the page itself points at its requirements section, where a
  // "Complete the quests:" line lists them as sub-items.
  const self = (title: string) => titleKey(title) === titleKey(page.title);
  const seeRequirements = wikiLinks(box.previous).some(self);
  const quest: WikiQuest = {
    title: page.title,
    removed: page.categories.includes('Historical content'),
    event: page.categories.includes('Event content'),
    arena: ARENA_GAME.test(page.text),
    seasonal: false,
    trader: wikiLinks(box['given by'])[0] ?? (plainText(box['given by']) || undefined),
    locations: wikiLinks(box.location),
    tier: number(box['ll requirement']),
    tierQuests: number(box['ll quests']),
    level: modeNumber(box['pmc level'], 'pvp'),
    levelPve: modeNumber(box['pmc level'], 'pve'),
    loyalty: [],
    reputation: [],
    seasonalSkips: [],
    previous: wikiLinks(box.previous).filter((title) => !self(title)),
    previousStatus: previousStatus(box.previous),
    previousAny: /(?:^|>|\s)or(?:\s|<|$)/i.test(box.previous ?? ''),
    previousDelay: previousDelay(box.previous),
    choices: [...new Set(templateCalls(page.text, 'Multiple choice').flatMap((c) => wikiLinks(c['1'] ?? '')))].filter((t) => !self(t)),
    seasonalUnavailable: false,
    kappa: box.reqkappa === undefined || plainText(box.reqkappa) === '' ? undefined : /^yes/i.test(plainText(box.reqkappa)),
    notes: [],
    objectives: [],
    items: questItems(page.text),
    rewards: [],
    pictures: [],
    weapons: weaponBuilds(page.text),
  };

  const addPrevious = (text: string) => {
    if (!seeRequirements) return;
    for (const title of wikiLinks(text)) {
      if (!self(title) && !quest.previous.some((p) => titleKey(p) === titleKey(title))) quest.previous.push(title);
    }
  };
  let completeLine = false;
  for (const { depth, text } of bullets(sectionBody(page.text, /^requirements$/i))) {
    if (depth > 1) {
      if (completeLine) addPrevious(text);
      continue;
    }
    const plain = plainText(text);
    completeLine = /^(?:must )?(?:complete|finish)\b/i.test(plain);
    if (completeLine) {
      addPrevious(text);
      continue;
    }
    const faction = /only (?:obtainable|available) (?:by|for|to) (usec|bear)\b/i.exec(plain);
    const level = /must be (?:at least )?level (\d+)/i.exec(plain);
    const loyalty = /reach loyalty level (\d+) with/i.exec(plain);
    const reputation = /reach (-?\d+(?:\.\d+)?) (?:reputation|standing) with/i.exec(plain);
    // "Scav karma of at least +3"; "Scav karma of -1" means -1 or lower.
    const karma = /^scav karma of (at least|at most|below|above|less than|more than)?\s*([+-]?\d+(?:\.\d+)?)/i.exec(plain);
    const edition = /only available (?:to buyers of|in) the "?([^"]+?)"? edition/i.exec(plain);
    if (level) {
      quest.level ??= Number(level[1]);
      quest.levelPve ??= Number(level[1]);
    }
    else if (loyalty) for (const trader of wikiLinks(text)) quest.loyalty.push({ trader, level: Number(loyalty[1]) });
    else if (reputation && wikiLinks(text).length) {
      for (const trader of wikiLinks(text)) quest.reputation.push({ trader, value: Number(reputation[1]) });
    } else if (karma) {
      const value = Number(karma[2]);
      const word = (karma[1] ?? '').toLowerCase();
      const compare = KARMA_COMPARE[word] ?? (value < 0 ? '<=' : '>=');
      quest.reputation.push({ trader: 'Fence', value, compare });
    }
    else if (/must be playing in the .*seasonal/i.test(plain)) quest.seasonal = true;
    else if (faction) quest.faction = faction[1].toLowerCase() as 'usec' | 'bear';
    else if (edition) quest.notes.push({ kind: 'edition', text: edition[1] });
    else if (plain && !/^(?:must )?(?:accept|complete|finish)\b/i.test(plain)) quest.notes.push({ kind: 'text', text: plain });
  }
  for (const change of templateCalls(page.text, 'Seasonal change')) {
    const text = plainText(change['1'] ?? '');
    if (/cannot be (?:obtained|started|accepted)|is not available/i.test(text)) quest.seasonalUnavailable = true;
    else if (text) quest.notes.push({ kind: 'seasonalChange', text });
    const skipped = /without (?:completing|having completed)\s+([\s\S]*)$/i.exec(change['1'] ?? '');
    if (skipped) quest.seasonalSkips.push(...wikiLinks(skipped[1]));
  }

  for (const { depth, text } of bullets(sectionBody(page.text, /^objectives$/i))) {
    const optional = /^\(\s*'*\s*optional\s*'*\s*\)/i.test(text);
    const plain = plainText(text).replace(/^\(\s*optional\s*\)\s*/i, '');
    if (!plain) continue;
    quest.objectives.push({
      text: plain,
      optional,
      ...(depth > 1 ? { sub: true } : {}),
      links: wikiLinks(text).filter((l) => !FOUND_IN_RAID.test(l)),
      foundInRaid: foundInRaid(text),
      ...countBeforeLink(text),
    });
  }
  quest.rewards = bullets(sectionBody(page.text, /^rewards$/i))
    .filter((b) => b.depth === 1)
    .map((b) => b.text);
  quest.pictures = guidePictures(page.text);
  return quest;
}

/** Text without its wikitables ("{|" … "|}"), where the guide keeps item icons. */
function withoutTables(text: string): string {
  let depth = 0;
  const kept: string[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('{|')) depth++;
    else if (depth > 0 && trimmed.startsWith('|}')) {
      depth--;
      continue;
    }
    if (depth === 0) kept.push(line);
  }
  return kept.join('\n');
}

/** Splits "File:A.png|alt=x|A [[B|c]] d" at the bars that are outside links and templates. */
function splitBars(value: string): string[] {
  const parts = [''];
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const two = value.slice(i, i + 2);
    if (two === '[[' || two === '{{') depth++;
    else if ((two === ']]' || two === '}}') && depth > 0) depth--;
    if (value[i] === '|' && depth === 0) parts.push('');
    else parts[parts.length - 1] += value[i];
    if (two === '[[' || two === '{{' || two === ']]' || two === '}}') parts[parts.length - 1] += value[++i];
  }
  return parts;
}

const PICTURE_OPTION = /^\s*(?:thumb(?:nail)?|frame(?:less|d)?|border|left|right|center|centre|none|upright(?:\s*=?\s*[\d.]+)?|\d*x?\d+\s*px|(?:alt|link|class|page|lang)\s*=.*)\s*$/i;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i;

/**
 * The pictures of a page's "Guide" section and its subsections: gallery lines ("File:A.png|Caption")
 * and pictures shown large ("[[File:A.png|thumb|Caption]]", 200px or more). Item icons sit in tables
 * and small inline pictures, which are left out. A page with two "Guide" sections (one with the
 * quest items' table, one with the text) has the pictures of both.
 */
export function guidePictures(text: string): WikiPicture[] {
  const all = sections(text);
  const out: WikiPicture[] = [];
  const add = (file: string, options: string[], section?: string) => {
    const name = file.replace(/^\s*(?:file|image)\s*:/i, '').replace(/_/g, ' ').trim();
    if (!IMAGE_FILE.test(name) || out.some((p) => p.file.toLowerCase() === name.toLowerCase())) return;
    const caption = plainText(options.filter((o) => !PICTURE_OPTION.test(o)).at(-1) ?? '');
    out.push({ file: name, ...(caption ? { caption } : {}), ...(section ? { section } : {}) });
  };
  let read = 0; // sections already read, so that a "Guide" inside a "Guide" is read once
  all.forEach((guide, start) => {
    if (start < read || guide.level === 0 || !/^guide$/i.test(guide.heading)) return;
    for (const [n, s] of all.slice(start).entries()) {
      if (n > 0 && s.level <= guide.level) break;
      read = start + n + 1;
      const section = n > 0 ? s.heading : undefined;
      const body = withoutTables(s.body);
      for (const gallery of body.matchAll(/<gallery[^>]*>([\s\S]*?)<\/gallery>/gi)) {
        for (const line of gallery[1].split('\n')) {
          const [file = '', ...options] = splitBars(line.trim());
          if (file.trim()) add(file, options, section);
        }
      }
      for (const link of body.replace(/<gallery[^>]*>[\s\S]*?<\/gallery>/gi, '').matchAll(/\[\[\s*(?:file|image)\s*:([^\]|]+)((?:\|(?:[^[\]]|\[\[[^\]]*\]\])*)?)\]\]/gi)) {
        const options = splitBars(link[2]).slice(1);
        const width = Math.max(0, ...options.map((o) => Number(/^\s*(\d+)\s*(?:x\d+\s*)?px\s*$/i.exec(o)?.[1] ?? 0)));
        if (options.some((o) => /^\s*(?:thumb(?:nail)?|frame)\s*$/i.test(o)) || width >= 200) add(link[1], options, section);
      }
    }
  });
  return out;
}

/** An event section of the Events page. */
export interface WikiEvent {
  name: string;
  /** Heading text, for the link to the section. */
  heading: string;
  start?: string;
  /** Listed above the page's "past events" notice. */
  active: boolean;
  seasonalOnly: boolean;
  /** Linked pages on the section's quest lines; the caller keeps those that are quest pages. */
  quests: string[];
  /** The section's other top-level lines: what the event changes (English). */
  changes: string[];
}

const PAST_NOTICE = /describes past events/i;

/**
 * The Events page lists events newest first and puts a "This section describes past events"
 * notice between the running events and the rest. Without that notice, an event counts as
 * running for `fallbackDays` after its start.
 */
export function parseEvents(text: string, today: string, fallbackDays = 21): WikiEvent[] {
  const events: WikiEvent[] = [];
  let past = false;
  const hasNotice = PAST_NOTICE.test(text);
  for (const section of sections(text)) {
    if (section.level === 2) {
      const match = /^(.*?)\s*\(([^()]*\d{4})\)\s*$/.exec(section.heading);
      if (match) {
        const start = parseDate(match[2]);
        const recent = start !== undefined && daysBetween(start, today) <= fallbackDays && daysBetween(start, today) >= 0;
        events.push({
          name: match[1].trim(),
          heading: section.heading,
          start,
          active: hasNotice ? !past : recent,
          seasonalOnly: /only available in the .*seasonal/i.test(plainText(section.body)),
          quests: section.body
            .split('\n')
            .filter((line) => /\bquests?\b/i.test(line))
            .flatMap((line) => wikiLinks(line)),
          changes: bullets(section.body)
            .filter((b) => b.depth === 1 && !/\bquests?\b/i.test(b.text))
            .map((b) => plainText(b.text))
            .filter(Boolean),
        });
      }
    }
    if (PAST_NOTICE.test(section.body)) past = true;
  }
  return events;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** A season page ("Season 1: KORD BREACH"). */
export interface WikiSeason {
  title: string;
  start?: string;
  end?: string;
  quests: string[];
  /** The "Global Modifiers" table: rules for every player of the season (English). */
  modifiers: { name: string; effect: string }[];
}

export function parseSeason(page: WikiPage): WikiSeason {
  const intro = plainText(page.text.split(/^==/m)[0] ?? '');
  const start = /(?:start(?:s|ed)?|begins|began)\s+on\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i.exec(intro);
  const end = /(?:end(?:s|ed)?|will end|finishes|finished)\s+on\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i.exec(intro);
  return {
    title: page.title,
    start: start ? parseDate(start[1]) : undefined,
    end: end ? parseDate(end[1]) : undefined,
    quests: bullets(sectionBody(page.text, /^seasonal quests$/i)).flatMap((b) => wikiLinks(b.text)),
    modifiers: (tables(sectionBody(page.text, /^global modifiers$/i))[0] ?? [])
      .map((row) => row.map((cell) => plainText(cell.replace(/\n+/g, '; '))))
      .filter((row) => row.length >= 3 && row[1] && !/^name$/i.test(row[1]))
      .map((row) => ({ name: row[1], effect: row[2] })),
  };
}

/** Whether a season runs on `today`: it has started, and its end (if known) has not passed. */
export const seasonRuns = (season: WikiSeason, today: string) =>
  season.start !== undefined && season.start <= today && (season.end === undefined || today <= season.end);
