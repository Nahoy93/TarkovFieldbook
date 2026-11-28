import type { WikiNote } from '../../src/data/types.ts';
import { bullets, parseDate, plainText, sectionBody, sections, templateCalls, templateParams, titleKey, wikiLinks } from './wikitext.ts';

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
  previous: string[];
  /** Old pages still have "reqkappa"; current pages leave it out. */
  kappa?: boolean;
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
    // A "previous" that links back to the page itself only points at its requirements section.
    previous: wikiLinks(box.previous).filter((title) => titleKey(title) !== titleKey(page.title)),
    kappa: box.reqkappa === undefined || plainText(box.reqkappa) === '' ? undefined : /^yes/i.test(plainText(box.reqkappa)),
    notes: [],
    objectives: [],
    rewards: [],
  };

  for (const { text } of bullets(sectionBody(page.text, /^requirements$/i))) {
    const plain = plainText(text);
    const level = /must be (?:at least )?level (\d+)/i.exec(plain);
    const loyalty = /reach loyalty level (\d+) with/i.exec(plain);
    const edition = /only available (?:to buyers of|in) the "?([^"]+?)"? edition/i.exec(plain);
    if (level) quest.level ??= Number(level[1]);
    else if (loyalty) for (const trader of wikiLinks(text)) quest.loyalty.push({ trader, level: Number(loyalty[1]) });
    else if (/must be playing in the .*seasonal/i.test(plain)) quest.seasonal = true;
    else if (edition) quest.notes.push({ kind: 'edition', text: edition[1] });
    else if (plain && !/^must (?:accept|complete)/i.test(plain)) quest.notes.push({ kind: 'text', text: plain });
  }
  for (const change of templateCalls(page.text, 'Seasonal change')) {
    const text = plainText(change['1'] ?? '');
    if (text) quest.notes.push({ kind: 'seasonalChange', text });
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
  };
}

/** Whether a season runs on `today`: it has started, and its end (if known) has not passed. */
export const seasonRuns = (season: WikiSeason, today: string) =>
  season.start !== undefined && season.start <= today && (season.end === undefined || today <= season.end);
