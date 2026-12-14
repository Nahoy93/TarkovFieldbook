/**
 * Temporary research for step 4 (the map), run once in CI because the sandbox cannot reach the wiki.
 * Reads only the Escape from Tarkov Wiki's API. Prints one JSON document between two marker lines.
 *
 * - Every interactive map ("Map:" pages): its base picture and each marker category with its icon,
 *   the kind the data step gives it and how many markers it has (cultist circles? loot? quest items?).
 * - Pages about cultist circles and ritual places.
 * - Customs: the history of its base picture and other Customs map pictures on the wiki.
 */
import { getJson } from '../scripts/data/http.ts';
import { markerKind } from '../scripts/data/wiki-places.ts';
import { WIKI_AGENT, apiUrl } from '../scripts/data/wiki.ts';

type Json = Record<string, any>;
const get = async (params: Record<string, string>): Promise<Json> => {
  await new Promise((r) => setTimeout(r, 400));
  return (await getJson(apiUrl(params), { headers: { 'user-agent': WIKI_AGENT } })) as Json;
};

const out: Json = {};

// The namespace of the interactive maps.
const site = await get({ action: 'query', meta: 'siteinfo', siprop: 'namespaces' });
const ns = Object.values(site.query.namespaces as Record<string, Json>).find((n) => n.name === 'Map' || n.canonical === 'Map');
out.mapNamespace = ns?.id;

const titles: string[] = [];
let cont: Json = {};
for (let i = 0; i < 10 && ns; i++) {
  const r = await get({ action: 'query', list: 'allpages', apnamespace: String(ns.id), aplimit: 'max', ...cont });
  titles.push(...(r.query.allpages as Json[]).map((p) => p.title));
  if (!r.continue) break;
  cont = r.continue;
}
out.mapPages = titles;

out.maps = {};
for (let i = 0; i < titles.length; i += 20) {
  const r = await get({ action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', titles: titles.slice(i, i + 20).join('|') });
  for (const page of r.query.pages as Json[]) {
    const rev = page.revisions?.[0];
    const text = rev?.slots?.main?.content ?? '';
    let json: Json | undefined;
    try {
      json = JSON.parse(text);
    } catch {
      out.maps[page.title] = { notJson: true, edited: rev?.timestamp };
      continue;
    }
    const counts = new Map<string, number>();
    for (const m of (json?.markers ?? []) as Json[]) counts.set(String(m.categoryId), (counts.get(String(m.categoryId)) ?? 0) + 1);
    out.maps[page.title] = {
      edited: rev?.timestamp,
      mapImage: json?.mapImage,
      bounds: json?.mapBounds,
      categories: ((json?.categories ?? []) as Json[]).map((c) => ({
        name: c.name,
        icon: c.icon,
        kind: markerKind(String(c.name ?? ''), String(c.icon ?? '')),
        markers: counts.get(String(c.id)) ?? 0,
        // A few titles of the markers, to see what an unknown category holds.
        sample: ((json?.markers ?? []) as Json[])
          .filter((m) => String(m.categoryId) === String(c.id))
          .slice(0, 3)
          .map((m) => m.popup?.title ?? ''),
      })),
    };
  }
}

// Pages about cultist circles and ritual places.
out.search = {};
for (const q of ['cultist circle', 'ritual circle', 'cultist ritual', 'summoning circle']) {
  const r = await get({ action: 'query', list: 'search', srsearch: q, srlimit: '15', srprop: 'snippet' });
  out.search[q] = (r.query.search as Json[]).map((s) => ({ title: s.title, snippet: String(s.snippet).replace(/<[^>]+>/g, '') }));
}

// Customs: the base picture's history and the other Customs map pictures.
const base = String(out.maps['Map:Customs']?.mapImage ?? 'Customs_Interactive_Map_Base.png').replace(/^.*\//, '');
const info = await get({ action: 'query', prop: 'imageinfo', titles: `File:${decodeURIComponent(base)}`, iiprop: 'timestamp|size|comment|user', iilimit: '20' });
out.customsBase = { file: base, history: (info.query.pages as Json[])[0]?.imageinfo };
const imgs = await get({ action: 'query', list: 'allimages', aiprefix: 'Customs', ailimit: '200', aiprop: 'timestamp|size' });
out.customsFiles = (imgs.query.allimages as Json[]).filter((f) => /map/i.test(f.name)).map((f) => ({ name: f.name, at: f.timestamp, w: f.width, h: f.height }));
const page = await get({ action: 'query', prop: 'images', titles: 'Customs', imlimit: 'max' });
out.customsPageImages = ((page.query.pages as Json[])[0]?.images ?? []).map((i: Json) => i.title).filter((t: string) => /map/i.test(t));

console.log('=== RESEARCH step4 START ===');
console.log(JSON.stringify(out));
console.log('=== RESEARCH step4 END ===');
