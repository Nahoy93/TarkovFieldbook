/**
 * The weapon builds of Mechanic's Gunsmith quests, as their wiki pages give them: the "Guide" lists
 * each weapon's specifications ("[[MP-133]] specifications:" and a bullet list), and the "Build"
 * section has an example build for each weapon in a tabber: a shopping list table (attachment, sold
 * by, loyalty level), a picture of the inspect view and one of the modding screen.
 */
import { fileName } from './wiki-places.ts';
import { bullets, plainText, sectionBody, tables, wikiLinks } from './wikitext.ts';

/** What a specification line asks of the weapon. */
export type WikiSpecKind =
  | 'durability'
  | 'ergonomics'
  | 'recoil'
  | 'sightingRange'
  | 'weight'
  | 'size'
  | 'magazine'
  | 'silencer'
  | 'tacticalDevice'
  | 'foregrip'
  | 'part'
  | 'other';

/** A line of a weapon's specifications. */
export interface WikiSpec {
  kind: WikiSpecKind;
  /** The line as plain text (English). */
  text: string;
  /** '>=', '<=', '>' or '<'; durability is an exact value. */
  compare?: string;
  value?: number;
  /** "A magazine with a capacity of 10 or no magazine". */
  orNone?: boolean;
  /** The parts the line names ("[[A]] + [[B]]"), for kind 'part'. */
  parts?: string[];
  /** "(Black)", "(Tan)": the colour the part must have. */
  variant?: string;
}

/** A row of a build's shopping list. */
export interface WikiShoppingRow {
  title: string;
  /** The icon the table shows. */
  icon?: string;
  variant?: string;
  /** Who sells it and at which loyalty levels ("LL1 (Barter)", "LL2 (Barter) after The Punisher - Part 2"). */
  sellers: { trader: string; offers: string[] }[];
}

/** A shopping list line: a part to buy, or a heading such as "OR" or "Magazine - You only need one of the below". */
export type WikiShoppingLine = WikiShoppingRow | { heading: string };

export interface WikiWeaponBuild {
  /** The weapon's page ("MP-133"). */
  weapon: string;
  /** The name the page shows for it, when it differs from the page title. */
  label?: string;
  specs: WikiSpec[];
  /** Notes on the specifications ("Despite the quest specifying a 8 slot build, 10 slots are currently accepted."). */
  notes: string[];
  /** The example build's shopping list. */
  shopping: WikiShoppingLine[];
  /** The example build's notes ("The stock has to be folded."). */
  buildNotes: string[];
  /** Pictures of the example build: the modding screen first, then the inspect view. */
  pictures: string[];
}

const SPEC_HEADER = /^\s*\[\[([^\]|]+?)(?:\|([^\]]*))?\]\]\s*specifications\s*:?\s*$/i;
const NUMBER = /(\d[\d,]*(?:\.\d+)?)/;

const num = (text: string) => Number(text.replace(/,/g, ''));

/** "45 or greater", "Over 10", "Less than 550", "850 or less": the comparison and the number. */
function comparison(plain: string): { compare?: string; value?: number } {
  const n = NUMBER.exec(plain);
  if (!n) return {};
  const value = num(n[1]);
  if (/\b(?:or (?:greater|more|higher|above)|at least|minimum)\b/i.test(plain)) return { compare: '>=', value };
  if (/\b(?:or (?:less|fewer|lower|below)|at most|maximum|no more than)\b/i.test(plain)) return { compare: '<=', value };
  if (/\b(?:over|more than|greater than|above)\b/i.test(plain)) return { compare: '>', value };
  if (/\b(?:under|less than|fewer than|below)\b/i.test(plain)) return { compare: '<', value };
  return { value };
}

/** One specification line, read. */
export function parseSpec(line: string): WikiSpec {
  const text = plainText(line);
  const lower = text.toLowerCase();
  const links = wikiLinks(line).filter((l) => !/^weapon mods$/i.test(l));
  // "[[AK Zenit RK-3 pistol grip]] (Black)": a colour after the link, not one in the part's name.
  const variant = /\(([^()]+)\)\s*$/.exec(plainText(line.replace(/\[\[[^\]]*\]\]/g, '')))?.[1];
  const withVariant = variant ? { variant } : {};
  if (/\bdurability\b/.test(lower)) return { kind: 'durability', text, ...comparison(text) };
  if (/\bergonomics\b/.test(lower)) return { kind: 'ergonomics', text, ...comparison(text) };
  if (/\brecoil\b/.test(lower)) return { kind: 'recoil', text, ...comparison(text) };
  if (/\bsighting range\b/.test(lower)) return { kind: 'sightingRange', text, ...comparison(text) };
  if (/\bkg\b.*\bweight\b|\bweight\b/.test(lower)) return { kind: 'weight', text, ...comparison(text) };
  if (/\bcells?\b|\bslots?\b/.test(lower)) return { kind: 'size', text, ...comparison(text) };
  if (/^an? (?:magazine|mag)\b/.test(lower)) {
    const capacity = /capacity of (?:at least )?(\d+)/i.exec(text);
    return {
      kind: 'magazine',
      text,
      ...(capacity ? { compare: '>=', value: Number(capacity[1]) } : {}),
      ...(/\bor no magazine\b/i.test(text) ? { orNone: true } : {}),
    };
  }
  if (/^an? (?:silencer|suppressor|sound suppressor)\b/.test(lower)) return { kind: 'silencer', text };
  if (/^any\b.*\btactical device\b/.test(lower)) return { kind: 'tacticalDevice', text };
  if (/^any\b.*\bforegrip\b/.test(lower)) return { kind: 'foregrip', text };
  if (links.length) return { kind: 'part', text, parts: links, ...withVariant };
  return { kind: 'other', text };
}

/** "[[File:A.png|800px|link=...]]" lines of a tab: the pictures it shows. */
const tabPictures = (content: string) =>
  [...content.matchAll(/\[\[\s*(?:file|image)\s*:[^\]]*\]\]/gi)].map((m) => fileName(m[0])).filter((f): f is string => !!f);

/** A tabber split into its tabs: "<tabber>Shopping List=…|-|Inspect View=…</tabber>". */
function tabs(block: string): { label: string; content: string }[] {
  const out: { label: string; content: string }[] = [];
  const tabber = /<tabber>([\s\S]*?)<\/tabber>/gi;
  for (const match of block.matchAll(tabber)) {
    for (const part of match[1].split(/\n?\|-\|/)) {
      const eq = /^([^=\n]*)=/.exec(part);
      if (!eq) continue;
      out.push({ label: eq[1].trim(), content: part.slice(eq[0].length) });
    }
  }
  return out;
}

/** The rows of a shopping list table, after its header row ("Icon, Attachment, Sold By, Loyalty Level"). */
function shoppingList(table: string[][]): WikiShoppingLine[] {
  const header = table.findIndex((row) => row.some((cell) => /^attachment$/i.test(plainText(cell))));
  if (header < 0) return [];
  const names = table[header].map((cell) => plainText(cell).toLowerCase());
  const col = (name: RegExp) => names.findIndex((n) => name.test(n));
  const part = col(/^attachment$/);
  const soldBy = col(/^sold by$/);
  const level = col(/^loyalty level$/);
  const out: WikiShoppingLine[] = [];
  for (const row of table.slice(header + 1)) {
    if (row.length === 1) {
      const heading = plainText(row[0]);
      if (heading) out.push({ heading });
      continue;
    }
    const cell = row[part] ?? '';
    const title = wikiLinks(cell)[0];
    if (!title) continue;
    const variant = /\(([^()]+)\)\s*$/.exec(plainText(cell.replace(/\[\[[^\]]*\]\]/g, '')))?.[1];
    const traders = (row[soldBy] ?? '').split(/<hr\s*\/?>/i);
    const levels = (row[level] ?? '').split(/<hr\s*\/?>/i);
    const sellers = traders
      .map((t, i) => ({
        trader: plainText(t),
        offers: (levels[i] ?? '')
          .split(/<br\s*\/?>/i)
          .map((l) => plainText(l))
          .filter(Boolean),
      }))
      .filter((s) => s.trader);
    const icon = fileName(row.find((c) => /\[\[\s*(?:file|image)\s*:/i.test(c)));
    out.push({ title, ...(icon ? { icon } : {}), ...(variant ? { variant } : {}), sellers });
  }
  return out;
}

/** Bullet lines of a block as plain text, without the ones every Gunsmith page has. */
const noteLines = (block: string) =>
  bullets(block)
    .map((b) => plainText(b.text))
    .filter((t) => t && !/quest check mark is not consistent/i.test(t));

/**
 * The weapon builds of a Gunsmith quest page, or an empty list for any other page. Each weapon of
 * the guide is paired with the example build in the same place of the build section's tabs.
 */
export function weaponBuilds(text: string): WikiWeaponBuild[] {
  const guide = sectionBody(text, /^guide$/i);
  if (!guide || !/specifications\s*:/i.test(guide)) return [];
  const builds: WikiWeaponBuild[] = [];
  let current: WikiWeaponBuild | null = null;
  for (const raw of guide.split('\n')) {
    const line = raw.trim();
    const header = SPEC_HEADER.exec(line);
    if (header) {
      const weapon = header[1].trim();
      const label = header[2] ? plainText(header[2]) : undefined;
      current = { weapon, ...(label && label !== weapon ? { label } : {}), specs: [], notes: [], shopping: [], buildNotes: [], pictures: [] };
      builds.push(current);
      continue;
    }
    if (!current) continue;
    const bullet = /^\*+\s*(.*)$/.exec(line);
    if (bullet) {
      if (bullet[1].trim()) current.specs.push(parseSpec(bullet[1]));
    } else if (/^'''\s*note\s*:?\s*'''/i.test(line)) {
      const note = plainText(line.replace(/^'''\s*note\s*:?\s*'''\s*:?/i, ''));
      if (note) current.notes.push(note);
    }
  }

  const build = sectionBody(text, /^builds?$/i) ?? '';
  const notes = noteLines(build.split(/<tabber>/i)[0]);
  let index = -1;
  for (const tab of tabs(build)) {
    const isList = /shop/i.test(tab.label);
    if (isList) {
      // "PP-19-01 Shop. List" names its weapon; "Shopping List" is the next one.
      const named = builds.findIndex((b) => tab.label.toLowerCase().startsWith(`${(b.label ?? b.weapon).toLowerCase()} `));
      index = named >= 0 ? named : index + 1;
    }
    const target = builds[Math.max(index, 0)];
    if (!target) continue;
    if (isList) {
      for (const table of tables(tab.content)) target.shopping.push(...shoppingList(table));
    } else if (/mod/i.test(tab.label)) target.pictures.unshift(...tabPictures(tab.content));
    else target.pictures.push(...tabPictures(tab.content));
  }
  for (const b of builds) b.buildNotes = notes;
  return builds;
}

/** The pages a page's weapon builds link to: the weapons, the parts the specifications name and those of the shopping lists. */
export const weaponBuildLinks = (builds: WikiWeaponBuild[]) =>
  builds.flatMap((b) => [
    b.weapon,
    ...b.specs.flatMap((s) => s.parts ?? []),
    ...b.shopping.flatMap((l) => ('title' in l ? [l.title] : [])),
  ]);
