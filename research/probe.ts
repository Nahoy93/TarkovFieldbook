// Temporary research probe, run only on research/** branches (see .github/workflows/research.yml).
// Logs what the wiki and the map sources contain, so the wiki comparison, the event quests and the
// interactive maps can be designed against real data. Not part of the app or the deploy.
import { readFileSync } from 'node:fs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const UA = 'quest-data-probe/0.1';
const WIKI_API = 'https://escapefromtarkov.fandom.com/api.php';
const GH = process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json' } : {};

const out = (...parts: unknown[]) =>
  console.log('P|', ...parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))));
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…(+${s.length - n})` : s);
const norm = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function get(url: string, init: { method?: string; headers?: Record<string, string> } = {}) {
  try {
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: { 'user-agent': UA, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(60_000),
    });
    const text = init.method === 'HEAD' ? '' : await res.text();
    return { status: res.status, headers: res.headers, text };
  } catch (error) {
    out('ERR', url, String(error));
    return null;
  }
}

async function json(url: string, headers: Record<string, string> = {}): Promise<J> {
  const res = await get(url, { headers });
  if (!res) return null;
  if (res.status !== 200) {
    out('HTTP', res.status, url, clip(res.text.replace(/\s+/g, ' '), 300));
    return null;
  }
  try {
    return JSON.parse(res.text);
  } catch {
    out('NOT JSON', url, clip(res.text.replace(/\s+/g, ' '), 300));
    return null;
  }
}

const wiki = (params: Record<string, string>) =>
  json(`${WIKI_API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`);

const titleOf = (link?: string) => {
  const m = link ? /\/wiki\/([^?#]+)/.exec(link) : null;
  return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : undefined;
};

// ---------- A. tarkov.dev snapshot ----------
const snap: J = JSON.parse(readFileSync('public/data/pvp.json', 'utf8'));
const tasks: J[] = snap.tasks;
const traderName = new Map<string, string>(snap.traders.map((t: J) => [t.id, t.name]));
out('A snapshot', snap.meta);
const perTrader = new Map<string, number>();
for (const t of tasks) perTrader.set(traderName.get(t.traderId) ?? t.traderId, (perTrader.get(traderName.get(t.traderId) ?? t.traderId) ?? 0) + 1);
out('A tasks per trader', Object.fromEntries(perTrader));
out('A wiki links', {
  withLink: tasks.filter((t) => t.wiki).length,
  fandom: tasks.filter((t) => /escapefromtarkov\.fandom\.com\/wiki\//.test(t.wiki ?? '')).length,
  otherHosts: [...new Set(tasks.filter((t) => t.wiki && !/fandom\.com/.test(t.wiki)).map((t) => new URL(t.wiki).host))],
});

const EVENT_CANDIDATES: Record<string, string[]> = {
  'Kolotun Dec 2025 (wiki Events page)': ['Missing in Action', 'Clearing the Way', 'Kolotun', 'Cold Start', 'Come by the Fire', 'Knuckle Sandwich', 'Self-Employed', 'Stay Frosty', 'Skiing with Skier', 'A Small Celebration'],
  'Halloween 2026 (keengamer guide)': ['Halloween: Rumors', 'The Best Defense', 'Follow-Up Examination', 'Unexpected Help', 'Initial Examination', 'Tightening the Quarantine', 'A New Vaccine', 'Danger Zone', 'Coincidence?', 'Prototyping', 'Enemy of My Enemy', 'Enemy of My Enemy - An Agreement', 'Blind the Enemy', 'High-Risk, High-Reward', 'First Results', 'Studying the Enemy', 'For the Greater Good', 'For the Greater Good - An Agreement', 'The Final Push'],
  'TarkovForge "running now"': ['A Familiar Face', 'A Simple Task in a Difficult Place', 'All-Inclusive Support', 'Callsign Malachite', 'Cut Down to the Root', 'Doxed', 'Ease the Move', 'Extending the Operation', 'Fog of War', 'Hidden Route', 'Information Trail', 'Lose the Tail', 'Number Temporarily Unavailable', 'Preserve a Valuable Piece', 'Scope the Clearing', 'Side Hustle', 'Breaking the Mold', 'Heavy Weapons Guy', 'In a Hurry', "Let's Start Over", 'Limits Are Only in Your Head', 'Next Candidate!', 'Slayer', 'True Marksman', "Winner's Pick"],
};
const byNorm = new Map<string, J>(tasks.map((t) => [norm(t.name), t]));
const describe = (t: J) =>
  `trader=${traderName.get(t.traderId)} lvl=${t.minLevel} map=${t.mapId ?? '-'} req=${t.requires.length} ll=${t.traderRequirements.length} progress=${JSON.stringify(t.progress)} kappa=${t.kappa} wiki=${titleOf(t.wiki) ?? '-'}`;
for (const [group, names] of Object.entries(EVENT_CANDIDATES)) {
  const found = names.filter((n) => byNorm.has(norm(n)));
  out(`A event candidates ${group}: ${found.length}/${names.length} present in tarkov.dev`);
  for (const n of names) {
    const t = byNorm.get(norm(n));
    const near = t ? [] : tasks.filter((x) => norm(x.name).includes(norm(n)) || norm(n).includes(norm(x.name))).map((x) => x.name);
    out('   ', n, t ? `FOUND ${describe(t)}` : `missing${near.length ? ` near: ${near.slice(0, 4).join(' | ')}` : ''}`);
  }
}
// Tasks with no prerequisites, no level and no trader level: event quests often look like this.
const loose = tasks.filter((t) => !t.requires.length && t.minLevel <= 1 && !t.traderRequirements.length);
out(`A tasks with no prerequisite, level or LL: ${loose.length}`, loose.slice(0, 60).map((t) => `${t.name} (${traderName.get(t.traderId)}${t.progress.length ? ', progress' : ''})`));

// ---------- B. Wiki ----------
const site = await wiki({ action: 'query', meta: 'siteinfo', siprop: 'general|statistics' });
out('B site', site?.query?.general?.sitename, site?.query?.general?.generator, site?.query?.statistics);

const categories = new Map<string, number>();
for (const prefix of ['Event', 'Events', 'Quest', 'Quests', 'Task', 'Halloween', 'Christmas', 'New Year', 'Winter', 'Seasonal', 'Operational', 'Kord', 'Season', 'Limited']) {
  const r = await wiki({ action: 'query', list: 'allcategories', acprefix: prefix, aclimit: '100', acprop: 'size' });
  const list: J[] = r?.query?.allcategories ?? [];
  for (const c of list) categories.set(c.category, c.pages ?? c.size ?? 0);
  out(`B categories ${prefix}*`, list.map((c) => `${c.category}(${c.pages ?? c.size})`).join('; ') || '-');
}
const search = await wiki({ action: 'query', list: 'search', srsearch: 'event', srnamespace: '14', srlimit: '50' });
out('B category search "event"', (search?.query?.search ?? []).map((x: J) => x.title).join('; ') || '-');

async function members(cat: string, cap = 1500): Promise<string[]> {
  const titles: string[] = [];
  let cont: Record<string, string> = {};
  for (let i = 0; i < 8; i++) {
    const r = await wiki({ action: 'query', list: 'categorymembers', cmtitle: cat, cmlimit: 'max', cmnamespace: '0', ...cont });
    if (!r) break;
    titles.push(...(r.query?.categorymembers ?? []).map((m: J) => m.title));
    if (!r.continue || titles.length >= cap) break;
    cont = r.continue;
  }
  return titles;
}

const eventCats = [...categories.keys()].filter((c) => /event|halloween|christmas|new year|winter|season|kord|limited/i.test(c)).slice(0, 25);
for (const c of eventCats) {
  const m = await members(`Category:${c}`, 200);
  out(`B members of Category:${c} (${m.length})`, m.slice(0, 80));
}

const questCats = [...categories.keys()].filter((c) => /quest|task/i.test(c) && !eventCats.includes(c)).slice(0, 20);
const questPages = new Map<string, string[]>();
for (const c of questCats) {
  const m = await members(`Category:${c}`);
  questPages.set(c, m);
  out(`B members of Category:${c}: ${m.length}`, m.slice(0, 6));
}
const mainCat = questPages.has('Quests') ? 'Quests' : [...questPages.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
if (mainCat) {
  const wikiQuests = questPages.get(mainCat) ?? [];
  const wikiSet = new Set(wikiQuests.map(norm));
  const td = tasks.map((t) => ({ t, title: titleOf(t.wiki) }));
  const unmatched = td.filter((x) => !x.title || !wikiSet.has(norm(x.title)));
  out(`B match on Category:${mainCat}: ${td.length - unmatched.length}/${td.length} tarkov.dev tasks have their wiki page in it`);
  out('B unmatched tarkov.dev tasks (first 30)', unmatched.slice(0, 30).map((x) => `${x.t.name} -> ${x.title ?? 'no link'}`));
  const tdSet = new Set(td.map((x) => (x.title ? norm(x.title) : '')));
  const wikiOnly = wikiQuests.filter((w) => !tdSet.has(norm(w)));
  out(`B wiki pages in Category:${mainCat} not linked from tarkov.dev: ${wikiOnly.length}`, wikiOnly.slice(0, 80));
}

function analyse(title: string, text: string, ts: string, cats: string[]) {
  const lines = text.split('\n');
  const headings = lines.map((l, i) => [i, l] as const).filter(([, l]) => /^=+[^=].*=+\s*$/.test(l.trim()));
  const templates = new Map<string, number>();
  for (const m of text.matchAll(/\{\{\s*([^|{}\n]+?)\s*(?=\||\}\})/g)) templates.set(m[1], (templates.get(m[1]) ?? 0) + 1);
  const files = [...text.matchAll(/\[\[(?:File|Image):([^|\]]+)/gi)].map((m) => m[1].trim());
  const galleries = [...text.matchAll(/<gallery[^>]*>([\s\S]*?)<\/gallery>/gi)].map((m) => m[1].trim().split('\n').length);
  out(`B PAGE ${title} | ${text.length} chars | rev ${ts}`);
  out('   categories', cats);
  out('   templates', [...templates.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${k}×${v}`));
  out('   headings', headings.slice(0, 70).map(([i, l]) => `${i}:${l.trim()}`));
  out(`   files ${files.length} (galleries: ${galleries.join(',') || 0})`, files.slice(0, 10));
  // The first infobox-like template call, complete.
  const start = text.search(/\{\{\s*Infobox/i);
  if (start >= 0) {
    let depth = 0;
    let end = start;
    for (let i = start; i < text.length - 1; i++) {
      if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; } else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) { end = i + 1; break; } }
    }
    out('   infobox', clip(text.slice(start, end), 2500));
  }
  const req = headings.find(([, l]) => /requirement/i.test(l));
  if (req) {
    const next = headings.find(([i]) => i > req[0]);
    out('   requirements section', clip(lines.slice(req[0], next ? next[0] : req[0] + 25).join('\n'), 1200));
  }
}

async function dump(titles: string[], full: Record<string, (text: string) => void> = {}) {
  for (let i = 0; i < titles.length; i += 10) {
    const batch = titles.slice(i, i + 10);
    const r = await wiki({ action: 'query', prop: 'revisions|categories', rvprop: 'content|timestamp', rvslots: 'main', titles: batch.join('|'), redirects: '1', cllimit: 'max' });
    if (!r) continue;
    if (r.query?.redirects) out('B redirects', r.query.redirects);
    if (r.query?.normalized) out('B normalized', r.query.normalized);
    for (const p of r.query?.pages ?? []) {
      if (p.missing) { out(`B PAGE ${p.title} | missing`); continue; }
      const rev = p.revisions?.[0];
      const text: string = rev?.slots?.main?.content ?? '';
      analyse(p.title, text, rev?.timestamp ?? '?', (p.categories ?? []).map((c: J) => c.title.replace(/^Category:/, '')));
      full[p.title]?.(text);
    }
  }
}

const gated = tasks.filter((t) => t.progress.length && t.wiki);
const llGated = tasks.find((t) => t.traderRequirements.length && t.wiki && !t.progress.length);
const sampleTitles = [
  ...new Map(gated.map((t) => [t.traderId, t])).values(),
].slice(0, 3).map((t) => titleOf(t.wiki)!);
out('B sample gated tasks', [...new Map(gated.map((t) => [t.traderId, t])).values()].slice(0, 3).map((t) => `${t.name}: ${describe(t)}`));
if (llGated) out('B sample LL task', `${llGated.name}: ${describe(llGated)}`);

const showLines = (from: number, count: number) => (text: string) => {
  const lines = text.split('\n');
  const start = from < 0 ? Math.max(0, lines.length + from) : from;
  out(`   lines ${start}..${start + count}`, clip(lines.slice(start, start + count).join('\n'), 6000));
};
await dump(
  ['Events', 'KORD_BREACH', 'Quests', 'Debut', 'Cold Start', 'Halloween: Rumors', 'Callsign Malachite', 'Side Hustle', ...sampleTitles, ...(llGated ? [titleOf(llGated.wiki)!] : [])],
  {
    Events: (text) => { showLines(0, 60)(text); showLines(-30, 30)(text); },
    KORD_BREACH: showLines(0, 80),
    'KORD BREACH': showLines(0, 80),
    Quests: showLines(0, 60),
  },
);

// One guide image: where it is served and under which licence.
const debut = await wiki({ action: 'query', prop: 'images', titles: 'Debut', imlimit: '20' });
const firstImage: string | undefined = debut?.query?.pages?.[0]?.images?.map((i: J) => i.title).find((t: string) => !/icon|\.svg$/i.test(t));
if (firstImage) {
  const info = await wiki({ action: 'query', prop: 'imageinfo', titles: firstImage, iiprop: 'url|size|mime|extmetadata' });
  const ii = info?.query?.pages?.[0]?.imageinfo?.[0];
  out('B image', firstImage, ii && { url: ii.url, size: [ii.width, ii.height, ii.size], mime: ii.mime, licence: ii.extmetadata?.LicenseShortName?.value, artist: clip(String(ii.extmetadata?.Artist?.value ?? ''), 120) });
}

// ---------- C. Map sources ----------
for (const repo of ['the-hideout/tarkov-dev', 'the-hideout/tarkov-dev-svg-maps']) {
  const r = await json(`https://api.github.com/repos/${repo}`, GH);
  out('C repo', repo, r && { branch: r.default_branch, licence: r.license?.spdx_id, name: r.license?.name, pushed: r.pushed_at, description: r.description });
}
const svgRoot = await json('https://api.github.com/repos/the-hideout/tarkov-dev-svg-maps/contents', GH);
out('C svg maps repo root', Array.isArray(svgRoot) ? svgRoot.map((e: J) => `${e.name}${e.type === 'dir' ? '/' : ` ${e.size}`}`) : svgRoot);

const tree = await json('https://api.github.com/repos/the-hideout/tarkov-dev/git/trees/main?recursive=1', GH);
const mapJson: string[] = (tree?.tree ?? []).map((e: J) => e.path).filter((p: string) => /maps?[^/]*\.json$/i.test(p));
out('C tarkov-dev map json files', mapJson, tree?.truncated ? 'tree truncated' : '');
const licenceFiles = (tree?.tree ?? []).map((e: J) => e.path).filter((p: string) => /licen[cs]e|copying|attribution/i.test(p));
out('C tarkov-dev licence files', licenceFiles);

const path = mapJson.find((p) => /src\/data\/maps\.json$/.test(p)) ?? mapJson[0];
if (path) {
  const groups = await json(`https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/${path}`);
  out('C maps config', path, Array.isArray(groups) ? `${groups.length} groups` : typeof groups);
  const keys = new Set<string>();
  for (const g of Array.isArray(groups) ? groups : []) {
    out('  group', { normalizedName: g.normalizedName, primaryPath: g.primaryPath, maps: g.maps?.length, keys: Object.keys(g).filter((k) => k !== 'maps') });
    for (const m of g.maps ?? []) {
      Object.keys(m).forEach((k) => keys.add(k));
      out('    map', {
        key: m.key, projection: m.projection, orientation: m.orientation, specific: m.specific, author: m.author, authorLink: m.authorLink,
        transform: m.transform, rotation: m.coordinateRotation, bounds: m.bounds, svgBounds: m.svgBounds, svgPath: m.svgPath, svgLayer: m.svgLayer,
        tilePath: m.tilePath, tileSize: m.tileSize, heightRange: m.heightRange, zoom: [m.minZoom, m.maxZoom],
        layers: (m.layers ?? []).map((l: J) => `${l.name}${l.svgLayer ? `/${l.svgLayer}` : ''}${l.extents ? ` ext${JSON.stringify(l.extents).length}` : ''}`),
      });
    }
  }
  out('C map entry keys', [...keys]);
  const customs = (Array.isArray(groups) ? groups : []).flatMap((g: J) => g.maps ?? []).find((m: J) => m.svgPath);
  for (const url of [customs?.svgPath].filter(Boolean)) {
    const head = await get(url, { method: 'HEAD' });
    out('C svg HEAD', url, head && { status: head.status, type: head.headers.get('content-type'), length: head.headers.get('content-length'), cors: head.headers.get('access-control-allow-origin'), cache: head.headers.get('cache-control') });
  }
}
out('done');
