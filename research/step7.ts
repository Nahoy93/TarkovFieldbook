/**
 * Temporary research for step 7 (crafts, barters and where items are found), run once in CI because
 * the sandbox cannot reach the wiki. Reads only the Escape from Tarkov Wiki's API. Prints one JSON
 * document between two marker lines.
 *
 * - F13: how the wiki keeps crafts and barters: the pages, their sections, a sample of their tables,
 *   and Lua modules or data pages that may hold them as data.
 * - F10: how item pages say where an item is found: the sections and infobox fields of hideout items,
 *   and the pages about loot containers.
 */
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

/** A page's headings, the templates it uses (with how often), and a few samples of its text. */
function outline(text: string) {
  const headings = [...text.matchAll(/^(=+)\s*(.*?)\s*\1\s*$/gm)].map((m) => `${m[1].length} ${m[2]}`);
  const templates = new Map<string, number>();
  for (const m of text.matchAll(/\{\{\s*([^|}\n]+)/g)) templates.set(m[1].trim(), (templates.get(m[1].trim()) ?? 0) + 1);
  const firstTable = text.indexOf('{|');
  return {
    length: text.length,
    headings: headings.slice(0, 80),
    templates: [...templates].sort((a, b) => b[1] - a[1]).slice(0, 40),
    invokes: [...new Set([...text.matchAll(/\{\{\s*#invoke:\s*([^|}]+)\|?([^|}]*)/g)].map((m) => `${m[1].trim()}|${m[2].trim()}`))].slice(0, 20),
    start: text.slice(0, 1500),
    table: firstTable >= 0 ? text.slice(firstTable, firstTable + 2500) : null,
  };
}

const out: Json = {};

// F13: the pages about crafts and barters.
out.search = {};
for (const q of ['crafts', 'hideout crafting', 'barter trades', 'barters']) {
  const r = await get({ action: 'query', list: 'search', srsearch: q, srlimit: '10', srprop: 'snippet|size' });
  out.search[q] = (r.query.search as Json[]).map((s) => ({ title: s.title, size: s.size }));
}
const craftPages = await texts(['Crafts', 'Crafting', 'Barter trades', 'Barters', 'Hideout']);
out.craftPages = Object.fromEntries(Object.entries(craftPages).map(([title, p]) => [title, { edited: p.edited, from: p.from, ...outline(p.text) }]));

// Lua modules and data pages that may keep crafts, barters or item data as data.
out.modules = {};
for (const prefix of ['Craft', 'Barter', 'Hideout', 'Item', 'Trade', 'Loot', 'Container']) {
  const r = await get({ action: 'query', list: 'allpages', apnamespace: '828', apprefix: prefix, aplimit: '50' });
  out.modules[prefix] = (r.query.allpages as Json[]).map((p) => p.title);
}
const moduleTitles = Object.values(out.modules as Record<string, string[]>).flat().slice(0, 30);
const modules = moduleTitles.length ? await texts(moduleTitles) : {};
out.moduleSamples = Object.fromEntries(Object.entries(modules).map(([title, p]) => [title, { length: p.text.length, edited: p.edited, start: p.text.slice(0, 1200) }]));

// A station page and its crafts, as the wiki shows them there.
const stations = await texts(['Booze generator', 'Workbench', 'Lavatory', 'Medstation', 'Bitcoin farm', 'Scav case']);
out.stationPages = Object.fromEntries(Object.entries(stations).map(([title, p]) => [title, { edited: p.edited, ...outline(p.text) }]));

// F10: hideout items, and what their pages say about where they are found.
const items = ['Bolts', 'Spark plug', 'Corrugated hose', 'Power supply unit', 'Electric motor', 'Military power filter', 'Gas analyzer', 'Wires', 'Toolset', 'Duct tape', 'Pack of nails', 'Screw nuts'];
const itemPages = await texts(items);
out.itemPages = {};
for (const [title, p] of Object.entries(itemPages)) {
  const infobox = /\{\{\s*Infobox[^]*?\n\}\}/i.exec(p.text)?.[0] ?? '';
  const fields = [...infobox.matchAll(/^\|\s*([\w ]+?)\s*=\s*(.*)$/gm)].map((m) => [m[1], m[2].slice(0, 160)]);
  const where = [...p.text.matchAll(/^(=+)\s*(.*?(?:location|spawn|found|where|loot).*?)\s*\1\s*$/gim)].map((m) => {
    const from = m.index! + m[0].length;
    const next = p.text.slice(from).search(/^=+[^=]/m);
    return { heading: m[2], text: p.text.slice(from, next >= 0 ? from + next : from + 1500).trim().slice(0, 1500) };
  });
  out.itemPages[title] = { edited: p.edited, from: p.from, fields, where, ...outline(p.text), start: p.text.slice(0, 600) };
}

// The pages about loot containers and what they hold.
for (const q of ['loot containers', 'containers toolbox', 'technical supply crate']) {
  const r = await get({ action: 'query', list: 'search', srsearch: q, srlimit: '10', srprop: 'size' });
  out.search[q] = (r.query.search as Json[]).map((s) => ({ title: s.title, size: s.size }));
}
const containers = await texts(['Loot', 'Containers', 'Loot containers', 'Toolbox', 'Technical supply crate']);
out.containerPages = Object.fromEntries(Object.entries(containers).map(([title, p]) => [title, { edited: p.edited, from: p.from, ...outline(p.text) }]));

console.log('=== RESEARCH step7 START ===');
console.log(JSON.stringify(out));
console.log('=== RESEARCH step7 END ===');
