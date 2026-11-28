import type { WikiNote } from '../../src/data/types.ts';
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
  /** "Reach Loyalty Level N with [[Trader]]" requirements. */
  loyalty: { trader: string; level: number }[];
  /** "Reach 0.2 reputation with [[Trader]]" requirements. */
  reputation: { trader: string; value: number }[];
  /** Quests the seasonal mode skips ("follows directly after X without completing [[Y]]"). */
  seasonalSkips: string[];
  previous: string[];
  /** The previous quests are alternatives ("A or B or C"): one of them unlocks the quest, usually through a counter. */
  previousAny: boolean;
  /** "{{Seasonal change|this quest cannot be obtained.}}" */
  seasonalUnavailable: boolean;
  /** Old pages still have "reqkappa"; current pages leave it out. */
  kappa?: boolean;
  /** "This quest is only obtainable by USEC PMCs." */
  faction?: 'usec' | 'bear';
  /** Requirements the data cannot check, and how the quest differs in the seasonal mode. */
  notes: WikiNote[];
  /** `sub` marks a "**" line under the objective before it. */
  objectives: { text: string; optional: boolean; sub?: boolean }[];
  /** Top-level reward lines (raw wikitext). */
  rewards: string[];
}

const number = (value?: string) => {
  const match = /\d+/.exec(plainText(value ?? ''));
  return match ? Number(match[0]) : undefined;
};

/** The parameters of the quest infobox, or null for a page that is no quest page. */
export const questInfobox = (text: string) => templateParams(text, 'Infobox quest');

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
    seasonal: false,
    trader: wikiLinks(box['given by'])[0] ?? (plainText(box['given by']) || undefined),
    locations: wikiLinks(box.location),
    tier: number(box['ll requirement']),
    tierQuests: number(box['ll quests']),
    level: number(box['pmc level']),
    loyalty: [],
    reputation: [],
    seasonalSkips: [],
    previous: wikiLinks(box.previous).filter((title) => !self(title)),
    previousAny: /(?:^|>|\s)or(?:\s|<|$)/i.test(box.previous ?? ''),
    seasonalUnavailable: false,
    kappa: box.reqkappa === undefined || plainText(box.reqkappa) === '' ? undefined : /^yes/i.test(plainText(box.reqkappa)),
    notes: [],
    objectives: [],
    rewards: [],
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
    const edition = /only available (?:to buyers of|in) the "?([^"]+?)"? edition/i.exec(plain);
    if (level) quest.level ??= Number(level[1]);
    else if (loyalty) for (const trader of wikiLinks(text)) quest.loyalty.push({ trader, level: Number(loyalty[1]) });
    else if (reputation && wikiLinks(text).length) {
      for (const trader of wikiLinks(text)) quest.reputation.push({ trader, value: Number(reputation[1]) });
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
    if (plain) quest.objectives.push({ text: plain, optional, ...(depth > 1 ? { sub: true } : {}) });
  }
  quest.rewards = bullets(sectionBody(page.text, /^rewards$/i))
    .filter((b) => b.depth === 1)
    .map((b) => b.text);
  return quest;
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
