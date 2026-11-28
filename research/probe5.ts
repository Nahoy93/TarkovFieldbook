// Temporary research probe 5 (research branch only): dumps one compact JSON line per quest
// (tarkov.dev fields next to the wiki infobox) and the wiki-only quest pages, for offline analysis. Not part of the app or the deploy.
import { readFileSync } from 'node:fs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const UA = 'quest-data-probe/0.5';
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
out('maps in snapshot', snap.maps.map((m: J) => `${m.name} -> ${titleOf(m.wiki) ?? '-'}`));
out('stations in snapshot', snap.hideout.map((s: J) => `${s.name} (${s.levels.length})`));

for (const prefix of ['Hideout', 'Location', 'Map', 'Extract']) {
  const r = await wiki({ action: 'query', list: 'allcategories', acprefix: prefix, aclimit: '50', acprop: 'size' });
  out(`categories ${prefix}*`, (r?.query?.allcategories ?? []).map((c: J) => `${c.category}(${c.pages ?? c.size})`).join('; ') || '-');
}

const headingsOf = (text: string) => text.split('\n').map((l, i) => [i, l.trim()] as const).filter(([, l]) => /^=+[^=].*=+$/.test(l)).map(([i, l]) => `${i}:${l}`);
const firstTemplate = (text: string, name: RegExp) => {
  const start = text.search(name);
  if (start < 0) return '';
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; } else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) return text.slice(start, i + 1); }
  }
  return text.slice(start, start + 1500);
};
const sectionText = (text: string, re: RegExp, max: number) => {
  const m = re.exec(text);
  if (!m) return 'no section';
  const rest = text.slice(m.index);
  const next = rest.slice(m[0].length).search(/^==[^=]/m);
  return clip(next >= 0 ? rest.slice(0, m[0].length + next) : rest, max);
};

const mapTitles = ['Customs', 'Woods', 'Factory', 'Streets of Tarkov', 'Ground Zero'];
const hideoutTitles = ['Hideout', 'Lavatory', 'Medstation', 'Generator', 'Workbench', 'Stash'];
const lookup = await pages([...mapTitles, ...hideoutTitles]);
for (const title of mapTitles) {
  const p = lookup(title);
  if (!p) { out(`PAGE ${title} | missing`); continue; }
  out(`MAP ${p.title} | ${p.text.length} | categories ${JSON.stringify(p.categories)}`);
  out('   headings', headingsOf(p.text).slice(0, 60));
  console.log(clip(firstTemplate(p.text, /\{\{\s*Infobox/i), 1800));
  console.log(sectionText(p.text, /^==\s*Extract[^=]*==\s*$/im, 3500));
  console.log(sectionText(p.text, /^==\s*(Bosses|Enemies|Inhabitants)[^=]*==\s*$/im, 1500));
}
for (const title of hideoutTitles) {
  const p = lookup(title);
  if (!p) { out(`PAGE ${title} | missing`); continue; }
  out(`HIDEOUT ${p.title} | ${p.text.length} | categories ${JSON.stringify(p.categories)}`);
  out('   headings', headingsOf(p.text).slice(0, 80));
  console.log(clip(p.text.slice(0, title === 'Hideout' ? 2500 : 4500), title === 'Hideout' ? 2500 : 4500));
}
// Extraction points may live on subpages.
const sub = await wiki({ action: 'query', list: 'allpages', apprefix: 'Customs/', aplimit: '20' });
out('Customs subpages', (sub?.query?.allpages ?? []).map((p: J) => p.title));
const ext = await wiki({ action: 'query', list: 'search', srsearch: 'intitle:extraction', srlimit: '20' });
out('extraction pages', (ext?.query?.search ?? []).map((p: J) => p.title));
out('done');
