/**
 * The wiki's Crafts and Barter trades pages: under a heading per hideout station or trader, a table
 * with a row per craft or trade: the items it takes, "→", the station's level and time (or the trader
 * and loyalty level, with what unlocks it), "→", and what it gives. Item cells write each item as its
 * icon linked to its page, a count ("x2") and its name ("[[File:Bolts icon.png|link=Bolts]] x2<br/>[[Bolts]]").
 */
import { plainText, sections, tables, wikiLinks } from './wikitext.ts';

export interface WikiTradeItem {
  /** The item's page. */
  title: string;
  count: number;
  /** The icon the table shows. */
  icon?: string;
  /** A tool: the craft gives it back (its icon has the wiki's blue wrench, "Toolset tool.png"). */
  tool?: true;
}

/** What else a craft or trade waits for, as the wiki says it. */
export interface WikiUnlock {
  /** Quests that unlock it: any one of them, done ('complete') or accepted ('active'). */
  quests?: string[];
  status?: 'complete' | 'active';
  /** A story chapter the player must have reached. */
  chapter?: string;
  /** Anything else, as plain text ("After unlocking it in Season 1: KORD BREACH"). */
  note?: string;
}

export interface WikiCraft {
  /** The station's name as the table writes it ("Booze generator"). */
  station: string;
  /** Missing for a station without levels in the table (the Bitcoin farm). */
  level?: number;
  /** Seconds; missing when the table gives none. */
  time?: number;
  needs: WikiTradeItem[];
  gives: WikiTradeItem[];
  unlock?: WikiUnlock;
  /** The station needs power the whole time. */
  power?: true;
}

export interface WikiBarter {
  trader: string;
  level: number;
  needs: WikiTradeItem[];
  gives: WikiTradeItem[];
  unlock?: WikiUnlock;
}

const ICON = /\[\[\s*File:([^|\]]+)\|[^\]]*?link=([^\]|]+)\]\](?:\s*x\s*(\d+))?/gi;
/** The icons of tools, which the craft gives back: "Screwdriver tool.png". */
const TOOL = / tool\.\w+$/i;

/** The items of a cell: each icon linked to its item page, with its count (1 when none is written). */
export function tradeItems(cell: string): WikiTradeItem[] {
  const out: WikiTradeItem[] = [];
  for (const m of cell.matchAll(ICON)) {
    const title = m[2].replace(/_/g, ' ').trim();
    if (!title) continue;
    const icon = m[1].trim();
    out.push({ title, count: m[3] ? Number(m[3]) : 1, icon, ...(TOOL.test(icon) ? { tool: true as const } : {}) });
  }
  // A cell that names an item without its icon.
  if (!out.length) for (const title of wikiLinks(cell)) out.push({ title, count: 1 });
  return out;
}

const UNITS: [RegExp, number][] = [
  [/^d(?:ays?)?$/, 86_400],
  [/^h(?:rs?|ours?)?$/, 3_600],
  [/^m(?:in(?:ute)?s?)?$/, 60],
  [/^s(?:ec(?:ond)?s?)?$/, 1],
];

/** "3 h 3 min 20 sec", "2 hours", "45 minutes" in seconds; undefined when there is no time. */
export function duration(text: string): number | undefined {
  let total = 0;
  let found = false;
  for (const m of text.toLowerCase().matchAll(/(\d+(?:[.,]\d+)?)\s*([a-z]+)/g)) {
    const unit = UNITS.find(([re]) => re.test(m[2]));
    if (!unit) continue;
    total += Number(m[1].replace(',', '.')) * unit[1];
    found = true;
  }
  return found ? Math.round(total) : undefined;
}

/** What unlocks a row: the part after its "<hr/>" (crafts) or after the loyalty level (trades). */
export function unlockOf(text: string): WikiUnlock | undefined {
  const plain = plainText(text.replace(/\[\[File:[^\]]*\]\]/gi, ''));
  if (!plain) return undefined;
  const task = /\b(accepting|completing)\b[^\n]*?\btask\b([\s\S]*)$/i.exec(text);
  if (task) {
    const quests = wikiLinks(task[2]);
    if (quests.length) return { quests, status: /^accepting$/i.test(task[1]) ? 'active' : 'complete' };
  }
  const chapter = /story chapter\s*\[\[([^\]|]+)/i.exec(text);
  // A page title's "(story chapter)" only tells the page apart from others of the same name.
  if (chapter) return { chapter: chapter[1].replace(/\s*\([^)]*\)\s*$/, '').trim() };
  return { note: plain };
}

/** The rows of the tables under each heading: [heading, cells] for each row with its two arrows. */
function rowsByHeading(text: string): [string, string[]][] {
  const out: [string, string[]][] = [];
  for (const section of sections(text)) {
    if (section.level < 3) continue;
    for (const table of tables(section.body)) {
      for (const cells of table) {
        if (cells.length >= 5 && cells[1].includes('→') && cells[3].includes('→')) out.push([section.heading, cells]);
      }
    }
  }
  return out;
}

/** "[[File:Generator Portrait.png|Electricity]] required during the entire process". */
const POWER = /\[\[File:[^\]]*\]\][^<\n]*required during the entire process/gi;

/** The Crafts page: every craft of every station. */
export function parseCrafts(text: string): WikiCraft[] {
  const out: WikiCraft[] = [];
  for (const [heading, cells] of rowsByHeading(text)) {
    const [module, after = ''] = cells[2].split(/<hr\s*\/?>/i);
    const name = /\[\[[^\]|]*\|([^\]]+)\]\]|\[\[([^\]|]+)\]\]/.exec(module);
    const label = (name?.[1] ?? name?.[2] ?? heading).trim();
    const level = /\blevel\s*(\d+)\s*$/i.exec(label);
    const needs = tradeItems(cells[0]);
    const gives = tradeItems(cells[4]);
    if (!needs.length || !gives.length) continue;
    const time = duration(plainText(module.replace(/\[\[[^\]]*\]\]/g, '')));
    const unlock = unlockOf(after.replace(POWER, ''));
    out.push({
      station: (level ? label.slice(0, level.index).trim() : label) || heading,
      ...(level ? { level: Number(level[1]) } : {}),
      ...(time !== undefined ? { time } : {}),
      needs,
      gives,
      ...(unlock ? { unlock } : {}),
      ...(/required during the entire process/i.test(after) ? { power: true as const } : {}),
    });
  }
  return out;
}

/** The Barter trades page: every trade of every trader. */
export function parseBarters(text: string): WikiBarter[] {
  const out: WikiBarter[] = [];
  for (const [heading, cells] of rowsByHeading(text)) {
    const who = cells[2];
    const ll = /\[\[([^\]|]+)\|[^\]]*?\bLL\s*(\d+)\s*\]\]/i.exec(who);
    const needs = tradeItems(cells[0]);
    const gives = tradeItems(cells[4]);
    if (!ll || !needs.length || !gives.length) continue;
    const unlock = unlockOf(who.slice(ll.index + ll[0].length));
    out.push({ trader: ll[1].trim() || heading, level: Number(ll[2]), needs, gives, ...(unlock ? { unlock } : {}) });
  }
  return out;
}
