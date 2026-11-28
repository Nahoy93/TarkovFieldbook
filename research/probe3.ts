// Temporary research probe 3 (research branch only): dumps one compact JSON line per quest
// (tarkov.dev fields next to the wiki infobox) and the wiki-only quest pages, for offline analysis. Not part of the app or the deploy.
import { readFileSync } from 'node:fs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const UA = 'quest-data-probe/0.3';
const WIKI_API = 'https://escapefromtarkov.fandom.com/api.php';
const out = (...parts: unknown[]) =>
  console.log('P|', ...parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))));
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…(+${s.length - n})` : s);
const norm = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function json(url: string): Promise<J> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(90_000) });
    const text = await res.text();
    if (res.status !== 200) {
      out('HTTP', res.status, url.slice(0, 200), clip(text.replace(/\s+/g, ' '), 200));
      return null;
    }
    return JSON.parse(text);
  } catch (error) {
    out('ERR', url.slice(0, 200), String(error));
    return null;
  }
}
const wiki = async (params: Record<string, string>) => {
  await sleep(300);
  return json(`${WIKI_API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`);
};
const titleOf = (link?: string) => {
  const m = link ? /\/wiki\/([^?#]+)/.exec(link) : null;
  return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : undefined;
};

/** Pages' wikitext and categories, 50 titles per request, following redirects. */
async function pages(titles: string[]) {
  const result = new Map<string, { title: string; text: string; categories: string[] }>();
  const redirect = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const r = await wiki({ action: 'query', prop: 'revisions|categories', rvprop: 'content', rvslots: 'main', titles: batch.join('|'), redirects: '1', cllimit: 'max' });
    for (const n of r?.query?.normalized ?? []) redirect.set(n.from, n.to);
    for (const n of r?.query?.redirects ?? []) redirect.set(n.from, n.to);
    for (const p of r?.query?.pages ?? []) {
      if (p.missing) continue;
      result.set(p.title, { title: p.title, text: p.revisions?.[0]?.slots?.main?.content ?? '', categories: (p.categories ?? []).map((c: J) => c.title.replace(/^Category:/, '')) });
    }
    if (r?.continue) out('WARN continue in batch', i, r.continue);
  }
  const lookup = (title: string) => {
    let t = title;
    for (let i = 0; i < 3 && redirect.has(t); i++) t = redirect.get(t)!;
    return result.get(t);
  };
  return lookup;
}

function infobox(text: string): Record<string, string> | null {
  const start = text.search(/\{\{\s*Infobox quest/i);
  if (start < 0) return null;
  let depth = 0;
  let end = text.length;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
    else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) { end = i - 1; break; } }
  }
  const body = text.slice(start + 2, end);
  const fields: Record<string, string> = {};
  // Split on top-level pipes only (links and templates also contain pipes).
  let level = 0;
  let current = '';
  const parts: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '[[' || two === '{{') { level++; current += two; i++; continue; }
    if (two === ']]' || two === '}}') { level--; current += two; i++; continue; }
    if (body[i] === '|' && level === 0) { parts.push(current); current = ''; continue; }
    current += body[i];
  }
  parts.push(current);
  for (const part of parts.slice(1)) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    fields[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim();
  }
  return fields;
}
const links = (value = '') => [...value.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map((m) => m[1].trim());
const plain = (value = '') => value.replace(/<[^>]+>/g, '').replace(/'''?/g, '').trim();


const section = (text: string, name: string) => {
  const m = new RegExp(`^==\\s*${name}\\s*==\\s*$`, 'mi').exec(text);
  if (!m) return [];
  const rest = text.slice(m.index + m[0].length);
  const end = rest.search(/^==[^=]/m);
  return (end >= 0 ? rest.slice(0, end) : rest).split('\n').filter((l) => /^\*/.test(l)).map((l) => l.trim());
};

const snap = JSON.parse(readFileSync('public/data/pvp.json', 'utf8'));
const tasks: J[] = snap.tasks;
const traderName = new Map<string, string>(snap.traders.map((t: J) => [t.id, t.name]));
const mapName = new Map<string, string>(snap.maps.map((m: J) => [m.id, m.name]));
const taskById = new Map<string, J>(tasks.map((t) => [t.id, t]));

const td = tasks.map((t) => ({ t, title: titleOf(t.wiki) }));
const lookup = await pages([...new Set(td.map((x) => x.title).filter(Boolean) as string[])]);
for (const { t, title } of td) {
  const page = title ? lookup(title) : undefined;
  const box = page ? infobox(page.text) : null;
  const w = box && {
    given: links(box['given by'])[0] ?? plain(box['given by']),
    loc: links(box.location),
    llr: plain(box['ll requirement'] ?? ''),
    llq: plain(box['ll quests'] ?? ''),
    pmc: plain(box['pmc level'] ?? ''),
    prev: links(box.previous),
    lead: links(box['leads to']),
    rel: links(box.related),
    kappa: box.reqkappa === undefined ? undefined : plain(box.reqkappa),
    cats: page!.categories,
    reqs: section(page!.text, 'Requirements').map(plain),
  };
  console.log('T|' + JSON.stringify({
    id: t.id, n: t.name, tr: traderName.get(t.traderId), lvl: t.minLevel, f: t.faction,
    map: t.mapId ? mapName.get(t.mapId) : null,
    maps: [...new Set(t.objectives.flatMap((o: J) => o.mapIds).map((id: string) => mapName.get(id) ?? id))],
    ll: t.traderRequirements.map((r: J) => [traderName.get(r.traderId), r.type, r.compare, r.value]),
    req: t.requires.map((r: J) => [taskById.get(r.taskId)?.name ?? r.taskId, r.status]),
    prog: t.progress.map((p: J) => [p.type, p.variableId, p.compare, p.value, p.traderIds.map((id: string) => traderName.get(id))]),
    kappa: t.kappa, lk: t.lightkeeper, w,
  }));
}

// Wiki-only quest pages: what they are (event, seasonal, historical, Arena ...).
const all: string[] = [];
let cont: Record<string, string> = {};
for (let i = 0; i < 6; i++) {
  const r = await wiki({ action: 'query', list: 'categorymembers', cmtitle: 'Category:Quests', cmlimit: 'max', cmnamespace: '0', ...cont });
  all.push(...(r?.query?.categorymembers ?? []).map((m: J) => m.title));
  if (!r?.continue) break;
  cont = r.continue;
}
const linked = new Set(td.map((x) => (x.title ? norm(x.title) : '')));
const wikiOnly = all.filter((title) => !linked.has(norm(title)));
const only = await pages(wikiOnly);
for (const title of wikiOnly) {
  const page = only(title);
  if (!page) { console.log('W|' + JSON.stringify({ t: title, missing: true })); continue; }
  const box = infobox(page.text);
  console.log('W|' + JSON.stringify({
    t: page.title, c: page.categories.filter((c) => c !== 'Quests'),
    given: box ? (links(box['given by'])[0] ?? plain(box['given by'])) : null,
    llr: box ? plain(box['ll requirement'] ?? '') : null, llq: box ? plain(box['ll quests'] ?? '') : null,
    prev: box ? links(box.previous) : [], loc: box ? links(box.location) : [],
    reqs: section(page.text, 'Requirements').map(plain),
    obj: section(page.text, 'Objectives').length, rew: section(page.text, 'Rewards').length,
    tpl: [...new Set([...page.text.matchAll(/\{\{\s*([^|{}\n]+?)\s*(?=\||\}\})/g)].map((m) => m[1]))].filter((n) => !/^(quote|PAGENAME|Navbox quests|Infobox quest)$/i.test(n)).slice(0, 6),
  }));
}
out('done', { tasks: td.length, wikiOnly: wikiOnly.length });
