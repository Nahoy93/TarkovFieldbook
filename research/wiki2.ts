/**
 * Temporary research, the second run, in CI because the sandbox cannot reach the wiki. Reads only the
 * Escape from Tarkov Wiki's API and prints one JSON document between two marker lines.
 *
 * - Step 4 (K4): the Cultists page, and the wiki's "…CultistMap" pictures with where they are used.
 * - Step 7 (F13): the full text of the Crafts and Barter trades pages, to read their tables.
 * - Step 7 (F10): what the pages of the items the hideout and quests need say about where they are found.
 */
import { readFileSync } from 'node:fs';
import { getJson } from '../scripts/data/http.ts';
import { WIKI_AGENT, apiUrl } from '../scripts/data/wiki.ts';

type Json = Record<string, any>;
const get = async (params: Record<string, string>): Promise<Json> => {
  await new Promise((r) => setTimeout(r, 400));
  return (await getJson(apiUrl(params), { headers: { 'user-agent': WIKI_AGENT } })) as Json;
};

/** The wikitext of some pages, by title (redirects followed). */
async function texts(titles: string[]): Promise<Record<string, { text: string; edited?: string; from?: string }>> {
  const out: Record<string, { text: string; edited?: string; from?: string }> = {};
  for (let i = 0; i < titles.length; i += 20) {
    const r = await get({ action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', redirects: '1', titles: titles.slice(i, i + 20).join('|') });
    const from = new Map(((r.query.redirects ?? []) as Json[]).map((x) => [x.to, x.from]));
    for (const page of r.query.pages as Json[]) {
      const rev = page.revisions?.[0];
      out[page.title] = { text: rev?.slots?.main?.content ?? '', edited: rev?.timestamp, from: from.get(page.title) };
    }
  }
  return out;
}

const out: Json = {};

// K4: the Cultists page in full, and the pictures that mark cultists on a map.
const cult = await texts(['Cultists']);
out.cultists = cult.Cultists ?? Object.values(cult)[0];
const files = await get({ action: 'query', list: 'search', srnamespace: '6', srsearch: 'CultistMap', srlimit: '50', srprop: 'size' });
const fileTitles = (files.query.search as Json[]).map((s) => s.title as string);
out.cultistFiles = [];
for (const title of fileTitles) {
  const r = await get({ action: 'query', titles: title, prop: 'imageinfo|revisions', iiprop: 'url|size|timestamp', rvprop: 'content', rvslots: 'main', list: 'imageusage', iutitle: title, iulimit: '20' });
  const page = (r.query.pages as Json[])[0];
  out.cultistFiles.push({
    title,
    info: page?.imageinfo?.[0] ? { url: page.imageinfo[0].url, w: page.imageinfo[0].width, h: page.imageinfo[0].height, at: page.imageinfo[0].timestamp } : null,
    description: String(page?.revisions?.[0]?.slots?.main?.content ?? '').slice(0, 600),
    usedOn: ((r.query.imageusage ?? []) as Json[]).map((u) => u.title),
  });
}

// F13: the crafts and barters, in full.
const trade = await texts(['Crafts', 'Barter trades']);
out.crafts = trade.Crafts;
out.barters = trade['Barter trades'];

// F10: where the items the hideout and quests need are found, as their pages say.
const items: string[] = JSON.parse(readFileSync(new URL('./items.json', import.meta.url), 'utf8'));
const pages = await texts(items);
out.items = {};
for (const [title, p] of Object.entries(pages)) {
  const where = [...p.text.matchAll(/^(=+)\s*(.*?(?:location|spawn|found|where|loot).*?)\s*\1\s*$/gim)].map((m) => {
    const from = m.index! + m[0].length;
    const next = p.text.slice(from).search(/^=+[^=]/m);
    return { heading: m[2], text: p.text.slice(from, next >= 0 ? from + next : from + 800).trim().slice(0, 800) };
  });
  out.items[title] = { from: p.from, length: p.text.length, where };
}

console.log(`cultists page: ${out.cultists?.text?.length ?? 0} chars; cultist map files: ${out.cultistFiles.length}; crafts: ${out.crafts?.text?.length ?? 0}; barters: ${out.barters?.text?.length ?? 0}; item pages: ${Object.keys(out.items).length}, with a location section: ${Object.values(out.items as Json).filter((i: Json) => i.where.length).length}`);
console.log('=== RESEARCH wiki2 START ===');
console.log(JSON.stringify(out));
console.log('=== RESEARCH wiki2 END ===');
