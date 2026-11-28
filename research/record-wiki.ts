/**
 * Temporary research step (removed before merging): records the wiki pages a wiki-only snapshot
 * would read, for offline work. Writes research-out/wiki-full.json: categories, every quest page,
 * the Events, Hideout, Quests, season, location and trader pages, the interactive map pages
 * (Map: namespace), the infoboxes of linked item pages, and the file addresses of their images.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { getJson } from '../scripts/data/http.ts';
import { WIKI_AGENT, apiUrl, categoryMembers, fetchPages } from '../scripts/data/wiki.ts';
import { bullets, sectionBody, tables, titleKey, wikiLinks } from '../scripts/data/wikitext.ts';

type Json = Record<string, any>;
const get = (url: string) => getJson(url, { headers: { 'user-agent': WIKI_AGENT } }) as Promise<Json>;
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 300));
let requests = 0;
const counted = async (url: string) => {
  requests++;
  await pause();
  return get(url);
};

const site = await counted(apiUrl({ action: 'query', meta: 'siteinfo', siprop: 'namespaces' }));
const namespaces = Object.values(site.query?.namespaces ?? {}) as Json[];
const mapNs = namespaces.find((n) => n.name === 'Map' || n.canonical === 'Map')?.id ?? 2900;

async function allPages(ns: number): Promise<string[]> {
  const out: string[] = [];
  let next: Record<string, string> = {};
  for (let i = 0; i < 20; i++) {
    const response = await counted(apiUrl({ action: 'query', list: 'allpages', apnamespace: String(ns), aplimit: 'max', ...next }));
    out.push(...(response.query?.allpages ?? []).map((p: Json) => p.title));
    if (!response.continue) break;
    next = Object.fromEntries(Object.entries(response.continue).map(([k, v]) => [k, String(v)]));
  }
  return out;
}

const categories: Record<string, string[]> = {};
for (const name of ['Quests', 'Historical content', 'Event content', 'Seasons', 'Locations', 'Traders', 'Keys', 'Quest items']) {
  categories[name] = await categoryMembers(get, `Category:${name}`, pause);
  requests++;
}
const mapPages = await allPages(mapNs);

const aliases = new Map<string, string>();
const fixed = [
  'Events',
  'Hideout',
  'Quests',
  'Map of Tarkov',
  'Traders',
  'Loyalty',
  'Kappa container',
  'Lightkeeper',
  'Character skills',
  ...categories.Seasons,
  ...categories.Locations,
  ...categories.Traders,
  ...categories.Quests,
  ...mapPages,
];
const pages = await fetchPages(get, fixed, aliases, pause);
requests += Math.ceil(new Set(fixed.map(titleKey)).size / 50);

// Item pages: everything the current quest pages, the hideout and the location pages link to from
// objectives, rewards, item tables and key tables.
const notCurrent = new Set([...categories['Historical content'], ...categories['Event content']].map(titleKey));
const linked = new Set<string>();
const addLinks = (text = '') => wikiLinks(text).forEach((t) => linked.add(t));
for (const page of pages.values()) {
  if (page.categories.includes('Quests') && !notCurrent.has(titleKey(page.title))) {
    for (const heading of [/^objectives$/i, /^rewards$/i, /^requirements$/i, /^initial equipment$/i]) {
      for (const b of bullets(sectionBody(page.text, heading))) addLinks(b.text);
    }
    for (const table of tables(page.text)) for (const row of table) for (const cell of row) addLinks(cell);
  }
}
const hideout = pages.get(titleKey('Hideout'));
if (hideout) addLinks(sectionBody(hideout.text, /^modules$/i));
for (const title of categories.Locations) {
  const page = pages.get(titleKey(title));
  if (page) addLinks(sectionBody(page.text, /keys/i));
}
// Boss pages, for spawn chances.
for (const title of categories.Locations) {
  const page = pages.get(titleKey(title));
  if (page) addLinks(sectionBody(page.text, /^boss(?:es)?$/i));
}
const known = new Set([...pages.keys()]);
const itemTitles = [...linked].filter((t) => !known.has(titleKey(t)));
const itemPages = await fetchPages(get, itemTitles, aliases, pause);
requests += Math.ceil(itemTitles.length / 50);

/** The first infobox of a page, or the page start when it has none. */
function infobox(text: string): string {
  const start = text.search(/\{\{\s*Infobox/i);
  if (start < 0) return text.slice(0, 2000);
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    const two = text.slice(i, i + 2);
    if (two === '{{') {
      depth++;
      i++;
    } else if (two === '}}') {
      depth--;
      i++;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start, start + 4000);
}
// A few whole pages show the layout around the infobox; the rest keep only their infobox.
const items = [...itemPages.values()].map((p, i) => ({ title: p.title, categories: p.categories, text: i < 12 ? p.text : infobox(p.text) }));
const bossPages = [...itemPages.values()].filter((p) => /spawn chance/i.test(p.text)).map((p) => ({ title: p.title, categories: p.categories, text: p.text }));

// Image addresses: item infobox images, trader and location images, interactive map backgrounds,
// and the icons in quest item tables.
const files = new Set<string>();
const fileName = (value = '') => {
  const name = value.replace(/^\s*\[\[(?:file|image):/i, '').split(/[|\]]/)[0].trim();
  return /\.(png|jpe?g|gif|webp|svg)$/i.test(name) ? name : undefined;
};
for (const item of items) {
  for (const m of item.text.matchAll(/\|\s*(image|icon|grid|inspect)\w*\s*=\s*([^\n|]+)/gi)) {
    const name = fileName(m[2]);
    if (name) files.add(name);
  }
}
for (const title of [...categories.Traders, ...categories.Locations]) {
  const page = pages.get(titleKey(title));
  const box = page ? infobox(page.text) : '';
  for (const m of box.matchAll(/\|\s*(image|icon)\w*\s*=\s*([^\n|]+)/gi)) {
    const name = fileName(m[2]);
    if (name) files.add(name);
  }
}
const markerImages = new Set<string>();
for (const title of mapPages) {
  const page = pages.get(titleKey(title));
  if (!page) continue;
  try {
    const json = JSON.parse(page.text);
    const background = fileName(json.mapImage ?? '');
    if (background) files.add(background);
    for (const marker of json.markers ?? []) {
      const image = fileName(marker.popup?.image ?? '');
      if (image) markerImages.add(image);
    }
  } catch {
    // Not JSON: recorded as it is.
  }
}
const fileList0 = (text = '') => [...text.matchAll(/\[\[\s*(?:file|image)\s*:\s*([^|\]]+)/gi)].map((m) => m[1].trim());
for (const title of categories.Locations) {
  const page = pages.get(titleKey(title));
  if (!page) continue;
  for (const heading of [/keys|key items/i, /^extract/i, /^transits?$/i, /^maps?$/i, /^boss(?:es)?$/i]) {
    for (const name of fileList0(sectionBody(page.text, heading))) if (fileName(name)) files.add(name);
  }
}
if (hideout) for (const name of fileList0(sectionBody(hideout.text, /^modules$/i))) if (/portrait/i.test(name)) files.add(name);
for (const page of pages.values()) {
  if (!page.categories.includes('Quests') || notCurrent.has(titleKey(page.title))) continue;
  for (const table of tables(page.text)) {
    if (!table.some((row) => row.some((cell) => /related quest items/i.test(cell)))) continue;
    for (const row of table) {
      const name = /\[\[(?:file|image):([^|\]]+)/i.exec(row[0] ?? '')?.[1];
      if (name) files.add(name.trim());
    }
  }
}

const images: Record<string, Json> = {};
const fileList = [...files];
for (let i = 0; i < fileList.length; i += 50) {
  const response = await counted(
    apiUrl({ action: 'query', prop: 'imageinfo', iiprop: 'url|size|mime', titles: fileList.slice(i, i + 50).map((f) => `File:${f}`).join('|') }),
  );
  const normalized = new Map((response.query?.normalized ?? []).map((n: Json) => [n.to, n.from]));
  for (const page of response.query?.pages ?? []) {
    const info = page.imageinfo?.[0];
    const asked = (normalized.get(page.title) as string | undefined) ?? page.title;
    images[asked.replace(/^File:/, '')] = info ? { title: page.title, url: info.url, width: info.width, height: info.height, mime: info.mime } : { title: page.title, missing: true };
  }
}

mkdirSync('research-out', { recursive: true });
const redirects = [...aliases].filter(([from, to]) => from !== to).map(([from, to]) => ({ from, to }));
writeFileSync(
  'research-out/wiki-full.json',
  JSON.stringify({ namespaces, mapNs, categories, mapPages, pages: [...pages.values()], items, bossPages, redirects, images, markerImages: [...markerImages] }),
);
console.log(
  `recorded ${pages.size} pages (${categories.Quests.length} quests, ${mapPages.length} map pages: ${mapPages.join(', ')}), ` +
    `${items.length} linked pages, ${Object.keys(images).length} images (${markerImages.size} marker images not resolved), ${requests} requests`,
);
