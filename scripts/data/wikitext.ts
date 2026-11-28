/**
 * Small readers for MediaWiki wikitext, enough for the Escape from Tarkov Wiki's quest, event,
 * season, location and hideout pages. They work on the page source, so a changed page layout
 * shows up as missing values (and a log line), never as an exception.
 */

/** Page title as MediaWiki compares it: spaces for underscores, no surrounding or repeated spaces, case-insensitive. */
export const titleKey = (title: string) => title.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/** Lowercase letters and digits only, for matching names that are written slightly differently. */
export const looseKey = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const LINK = /\[\[([^\]|]+?)(?:\|([^\]]*))?\]\]/g;
const SKIPPED_NAMESPACE = /^(?:file|image|category|media|special|template|[a-z]{2}(?:-[a-z]+)?):/i;

/** Targets of "[[Target|label]]" links, without "#anchors". Files, categories and interwiki links are skipped. */
export function wikiLinks(value = ''): string[] {
  const out: string[] = [];
  for (const match of value.matchAll(LINK)) {
    const target = match[1].trim();
    if (target.startsWith(':') || SKIPPED_NAMESPACE.test(target)) continue;
    const page = target.split('#')[0].replace(/_/g, ' ').trim();
    if (page && !out.includes(page)) out.push(page);
  }
  return out;
}

/** Removes {{...}} calls, innermost first, so nested templates go too. */
function dropTemplates(text: string): string {
  let current = text;
  for (let i = 0; i < 10; i++) {
    const next = current.replace(/\{\{[^{}]*\}\}/g, '');
    if (next === current) break;
    current = next;
  }
  return current;
}

/** Wikitext as plain text: links become their label, templates, tags and bold or italics marks are dropped. */
export function plainText(value = ''): string {
  let text = value.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>/gi, '');
  text = dropTemplates(text);
  text = text.replace(LINK, (_whole, target: string, label?: string) => {
    const t = target.trim();
    if (/^(?:file|image|category):/i.test(t)) return '';
    return (label ?? t.split('#')[0]).trim();
  });
  return text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The text between the "{{" that starts at `start` and its matching "}}", without the braces. */
function balancedTemplate(text: string, start: number): string | undefined {
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    const two = text.slice(i, i + 2);
    if (two === '{{') {
      depth++;
      i++;
    } else if (two === '}}') {
      depth--;
      i++;
      if (depth === 0) return text.slice(start + 2, i - 1);
    }
  }
  return undefined;
}

/** Splits on "|" outside links and nested templates. */
function splitParams(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '[[' || two === '{{') {
      depth++;
      current += two;
      i++;
    } else if ((two === ']]' || two === '}}') && depth > 0) {
      depth--;
      current += two;
      i++;
    } else if (body[i] === '|' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += body[i];
  }
  parts.push(current);
  return parts;
}

/**
 * Parameters of every call of a template, in page order: named ones by lowercased name,
 * unnamed ones as "1", "2", ...
 */
export function templateCalls(text: string, name: string): Record<string, string>[] {
  const calls: Record<string, string>[] = [];
  const pattern = new RegExp(`\\{\\{\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ _]')}\\s*(?=[|}])`, 'gi');
  for (const match of text.matchAll(pattern)) {
    const body = balancedTemplate(text, match.index ?? 0);
    if (body === undefined) continue;
    const params: Record<string, string> = {};
    let position = 0;
    for (const part of splitParams(body).slice(1)) {
      const eq = part.indexOf('=');
      // "=" inside a link or a nested template does not name the parameter.
      const nested = part.search(/\[\[|\{\{/);
      if (eq >= 0 && (nested < 0 || eq < nested)) params[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim();
      else params[String(++position)] = part.trim();
    }
    calls.push(params);
  }
  return calls;
}

/** Parameters of the first call of a template, or null when the page does not use it. */
export const templateParams = (text: string, name: string) => templateCalls(text, name)[0] ?? null;

export interface Section {
  heading: string;
  level: number;
  body: string;
}

/** The page split at its headings. Text before the first heading has level 0. */
export function sections(text: string): Section[] {
  const out: Section[] = [{ heading: '', level: 0, body: '' }];
  for (const line of text.split('\n')) {
    const match = /^(={2,6})\s*(.*?)\s*\1\s*$/.exec(line.trim());
    if (match) out.push({ heading: plainText(match[2]), level: match[1].length, body: '' });
    else out[out.length - 1].body += `${line}\n`;
  }
  return out;
}

/** Body of the first section whose heading matches, with its subsections. */
export function sectionBody(text: string, heading: RegExp): string | undefined {
  const all = sections(text);
  const index = all.findIndex((s) => s.level > 0 && heading.test(s.heading));
  if (index < 0) return undefined;
  const { level } = all[index];
  let body = all[index].body;
  for (const s of all.slice(index + 1)) {
    if (s.level <= level) break;
    body += `${'='.repeat(s.level)}${s.heading}${'='.repeat(s.level)}\n${s.body}`;
  }
  return body;
}

export interface Bullet {
  depth: number;
  text: string;
}

/** "* item" and "** sub item" lines of a block (raw wikitext after the stars). */
export function bullets(block = ''): Bullet[] {
  const out: Bullet[] = [];
  for (const line of block.split('\n')) {
    const match = /^(\*+)\s*(.*)$/.exec(line.trim());
    if (match && match[2]) out.push({ depth: match[1].length, text: match[2].trim() });
  }
  return out;
}

/** Every wikitable in a block, each as its rows, each row as its cells (raw wikitext, cell attributes removed). */
export function tables(block = ''): string[][][] {
  const out: string[][][] = [];
  let table: string[][] | null = null;
  let row: string[] | null = null;
  const endRow = () => {
    if (table && row?.length) table.push(row);
    row = null;
  };
  for (const raw of block.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('{|')) {
      table = [];
      row = null;
      continue;
    }
    if (!table) continue;
    if (line.startsWith('|}')) {
      endRow();
      out.push(table);
      table = null;
      continue;
    }
    if (line.startsWith('|-')) {
      endRow();
      row = [];
      continue;
    }
    if (line.startsWith('|+')) continue;
    if (line.startsWith('|') || line.startsWith('!')) {
      const cellsOfRow: string[] = row ?? [];
      row = cellsOfRow;
      // "!a !! b" and "|a || b" put several cells on one line.
      for (const cell of line.slice(1).split(line.startsWith('!') ? /!!|\|\|/ : /\|\|/)) {
        // In "style=... | content" the part before a single "|" outside links is the cell's attributes.
        const parts = splitParams(cell);
        cellsOfRow.push((parts.length > 1 && !/\[\[|\{\{/.test(parts[0]) ? parts.slice(1).join('|') : cell).trim());
      }
    } else if (row && (row as string[]).length) {
      const cellsOfRow = row as string[];
      cellsOfRow[cellsOfRow.length - 1] += `\n${raw}`;
    }
  }
  if (table) {
    endRow();
    out.push(table);
  }
  return out;
}

/** Rows of all wikitables in a block. */
export const tableRows = (block = '') => tables(block).flat();

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** "20 November 2026" or "November 20, 2026" as "2026-11-20"; undefined when the text is no such date. */
export function parseDate(text: string): string | undefined {
  const dayFirst = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(text);
  const monthFirst = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(text);
  const parts = dayFirst
    ? { day: dayFirst[1], month: dayFirst[2], year: dayFirst[3] }
    : monthFirst
      ? { day: monthFirst[2], month: monthFirst[1], year: monthFirst[3] }
      : undefined;
  if (!parts) return undefined;
  const month = MONTHS.indexOf(parts.month.toLowerCase());
  const day = Number(parts.day);
  if (month < 0 || day < 1 || day > 31) return undefined;
  return `${parts.year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** A page's address on the wiki. */
export function pageUrl(base: string, title: string, anchor?: string): string {
  const encode = (value: string) => encodeURI(value.replace(/ /g, '_')).replace(/\?/g, '%3F').replace(/&/g, '%26');
  return `${base}/wiki/${encode(title)}${anchor ? `#${encode(anchor)}` : ''}`;
}

/** The page title in a wiki address ("…/wiki/Shootout_Picnic" gives "Shootout Picnic"). */
export function titleFromUrl(link?: string): string | undefined {
  const match = link ? /\/wiki\/([^?#]+)/.exec(link) : null;
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]).replace(/_/g, ' ');
  } catch {
    return match[1].replace(/_/g, ' ');
  }
}
