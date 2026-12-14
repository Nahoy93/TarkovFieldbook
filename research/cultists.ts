/**
 * Temporary research, the third run, in CI because the sandbox cannot reach the wiki. The owner chose
 * the wiki's Cultists page as the source of the cultist areas (step 4, K4; 14 Dec 2026, "Wikins
 * kultistsida"). Reads only that page and its map pictures from the Escape from Tarkov Wiki's API, and
 * the interactive maps' pictures from the live site's maps.json, and writes the candidates for
 * scripts/guide-places/match.py.
 *
 *   node research/cultists.ts out/candidates.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getJson } from '../scripts/data/http.ts';
import { slug } from '../scripts/data/build.ts';
import { WIKI_AGENT, apiUrl } from '../scripts/data/wiki.ts';

type Json = Record<string, any>;
const MAPS = 'https://nahoy93.github.io/TarkovFieldbook/data/maps.json';
const get = async (params: Record<string, string>): Promise<Json> => {
  await new Promise((r) => setTimeout(r, 400));
  return (await getJson(apiUrl(params), { headers: { 'user-agent': WIKI_AGENT } })) as Json;
};

const out = process.argv[2];
if (!out) throw new Error('Usage: node research/cultists.ts out/candidates.json');

const page = await get({ action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', redirects: '1', titles: 'Cultists' });
const rev = (page.query.pages as Json[])[0].revisions[0];
const text: string = rev.slots.main.content;
const start = text.search(/^==\s*Location\s*==\s*$/m);
const end = text.slice(start + 1).search(/^==[^=]/m);
const location = text.slice(start, end >= 0 ? start + 1 + end : undefined);

// Each map's subsection ("====[[Customs]]====") and the pictures its gallery shows.
const sections = [...location.matchAll(/^=+\s*\[\[([^|\]]+)(?:\|([^\]]*))?\]\]\s*=+\s*$/gm)].map((m, i, all) => {
  const body = location.slice(m.index! + m[0].length, i + 1 < all.length ? all[i + 1].index : undefined);
  const files = [...body.matchAll(/^\s*(?:File|Image):([^|\n]+?)\s*(?:\|(.*))?$/gim)].map((f) => ({ file: f[1].trim(), caption: (f[2] ?? '').trim() }));
  return { title: m[1].trim(), label: (m[2] ?? m[1]).trim(), mapId: slug(m[1].trim()), text: body.replace(/<[^>]+>/g, '').replace(/^\s*(?:File|Image):.*$/gim, '').trim(), files };
});

const files = sections.flatMap((s) => s.files.map((f) => ({ ...f, mapId: s.mapId })));
const info = files.length
  ? await get({ action: 'query', titles: files.map((f) => `File:${f.file}`).join('|'), prop: 'imageinfo|revisions', iiprop: 'url|size|timestamp|user|comment', rvprop: 'content', rvslots: 'main' })
  : { query: { pages: [] } };
const byName = new Map(
  (info.query.pages as Json[]).map((p) => [String(p.title).replace(/^File:/, '').replace(/_/g, ' ').toLowerCase(), p] as const),
);
const pictures = files.flatMap((f) => {
  const p = byName.get(f.file.replace(/_/g, ' ').toLowerCase());
  const ii = p?.imageinfo?.[0];
  if (!ii) {
    console.log(`no picture info for ${f.file}`);
    return [];
  }
  return [
    {
      url: ii.url as string,
      file: f.file,
      quests: [],
      captions: [f.caption],
      maps: [f.mapId],
      size: [ii.width, ii.height],
      uploaded: ii.timestamp,
      by: ii.user,
      comment: ii.comment,
      description: String(p?.revisions?.[0]?.slots?.main?.content ?? '').slice(0, 800),
    },
  ];
});

const published = (await getJson(MAPS)) as Json;
const wanted = new Set(pictures.flatMap((p) => p.maps));
const plans = (published.plans as Json[]).filter((p) => wanted.has(p.mapId)).map((p) => ({ mapId: p.mapId, image: p.image, width: p.width, height: p.height }));
const cultistMarkers = Object.fromEntries((published.plans as Json[]).map((p) => [p.mapId, (p.markers as Json[]).filter((m) => m.kind === 'cultist').map((m) => [m.x, m.y, m.title])]));

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ plans, pictures }));
console.log(`Cultists page edited ${rev.timestamp}; ${sections.length} map sections, ${pictures.length} pictures; plans: ${plans.map((p) => `${p.mapId} ${p.width}x${p.height}`).join(', ')}`);
console.log('=== RESEARCH cultists page START ===');
console.log(JSON.stringify({ edited: rev.timestamp, location, sections, pictures, plans, cultistMarkers }));
console.log('=== RESEARCH cultists page END ===');
