// Temporary research probe 6 (research branch only): dumps one compact JSON line per quest
// (tarkov.dev fields next to the wiki infobox) and the wiki-only quest pages, for offline analysis. Not part of the app or the deploy.
import { readFileSync } from 'node:fs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const UA = 'quest-data-probe/0.6';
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





const snap = JSON.parse(readFileSync('public/data/pvp.json', 'utf8'));
for (const name of ['Customs', 'Woods']) {
  const m = snap.maps.find((x: J) => x.name === name);
  out(`SNAP map ${name}`, { duration: m.raidDuration, players: m.players, extracts: m.extracts.map((e: J) => `${e.name}/${e.faction}`), bosses: m.bosses.map((b: J) => `${b.name} ${b.chance}`), transits: m.transits.map((t: J) => t.name) });
}
for (const name of ['Lavatory', 'Medstation']) {
  const s = snap.hideout.find((x: J) => x.name === name);
  out(`SNAP station ${name}`, s.levels.map((l: J) => ({ level: l.level, time: l.constructionTime, items: l.items.map((i: J) => `${i.count}x ${i.item.name}${i.foundInRaid ? ' FIR' : ''}`), stations: l.stations, traders: l.traders, skills: l.skills })));
}
const lookup = await pages(['Hideout', 'Customs', 'Woods']);
const hideout = lookup('Hideout')!;
const i = hideout.text.search(/^==\s*Modules\s*==/m);
console.log('HIDEOUT MODULES 0..7000');
console.log(hideout.text.slice(i, i + 7000));
console.log('HIDEOUT MODULES around Lavatory');
const lav = hideout.text.indexOf('Lavatory', i + 200);
console.log(hideout.text.slice(Math.max(i, lav - 500), lav + 4500));
const customs = lookup('Customs')!.text;
const t = customs.search(/^==\s*Transits\s*==/m);
console.log('CUSTOMS TRANSITS');
console.log(customs.slice(t, t + 2200));
const woods = lookup('Woods')!.text;
const b = woods.search(/^==\s*Bosses\s*==/m);
console.log('WOODS BOSSES');
console.log(woods.slice(b, b + 2600));
const e = woods.search(/^==\s*Extractions\s*==/m);
console.log('WOODS EXTRACTIONS');
console.log(woods.slice(e, e + 1800));
out('done');
