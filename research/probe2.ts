// Temporary research probe 2 (research branch only): prototypes the wiki comparison over all
// quests, the event parsing of the Events page, and dumps a few full pages and the quest infobox
// template. Not part of the app or the deploy.
import { readFileSync } from 'node:fs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const UA = 'quest-data-probe/0.2';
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

// ---------- snapshot ----------
const snaps: Record<string, J> = {
  pvp: JSON.parse(readFileSync('public/data/pvp.json', 'utf8')),
  pve: JSON.parse(readFileSync('public/data/pve.json', 'utf8')),
};
const snap = snaps.pvp;
const tasks: J[] = snap.tasks;
const traderName = new Map<string, string>(snap.traders.map((t: J) => [t.id, t.name]));
const mapName = new Map<string, string>(snap.maps.map((m: J) => [m.id, m.name]));
const taskById = new Map<string, J>(tasks.map((t) => [t.id, t]));

// Raw game modes in the tasks file.
const raw = await json('https://json.tarkov.dev/regular/tasks');
const rawTasks: J[] = raw ? Object.values(raw.data?.tasks ?? {}) : [];
const withMode = rawTasks.filter((t) => t.gameMode !== undefined);
out('modes in regular tasks', withMode.map((t) => `${t.id} ${JSON.stringify(t.gameMode)} -> ${taskById.get(t.id)?.name ?? 'not in snapshot'}`));

// ---------- full dumps ----------
const dumpTitles = ['A Familiar Face...', 'Aid Stations', 'Keep Them in Line', 'Template:Infobox quest', 'Template:Infobox quest/doc', 'Season 2: UNTAR Control', 'Season 1: KORD BREACH', 'Game modes'];
const dumped = await pages(dumpTitles);
for (const title of dumpTitles) {
  const p = dumped(title);
  if (!p) { out(`PAGE ${title} | missing`); continue; }
  const text = p.text;
  if (/^Season/.test(title)) {
    const i = text.search(/==\s*Seasonal Quests\s*==/i);
    out(`PAGE ${p.title} | ${text.length} | categories ${JSON.stringify(p.categories)}`);
    out('   head', clip(text.slice(0, 900), 900));
    out('   seasonal quests', i >= 0 ? clip(text.slice(i, i + 2500), 2500) : 'no section');
  } else if (title === 'Game modes') {
    const i = text.search(/Seasonal/i);
    out(`PAGE ${p.title} | ${text.length}`, i >= 0 ? clip(text.slice(Math.max(0, i - 300), i + 1500), 1800) : 'no Seasonal');
  } else {
    out(`PAGE ${p.title} | ${text.length} | categories ${JSON.stringify(p.categories)}`);
    out('   text', clip(text, 4000));
  }
}

// ---------- comparison over all quests ----------
const td = tasks.map((t) => ({ t, title: titleOf(t.wiki) })).filter((x) => x.title);
const lookup = await pages([...new Set(td.map((x) => x.title!))]);
const fieldNames = new Map<string, number>();
const diffs: Record<string, string[]> = {};
const add = (kind: string, line: string) => (diffs[kind] ??= []).push(line);
let parsed = 0;
const levelHints = new Map<string, number>();
for (const { t, title } of td) {
  const page = lookup(title!);
  if (!page) { add('no page', `${t.name} -> ${title}`); continue; }
  const box = infobox(page.text);
  if (!box) { add('no infobox', t.name); continue; }
  parsed++;
  for (const k of Object.keys(box)) fieldNames.set(k, (fieldNames.get(k) ?? 0) + 1);
  // Trader
  const giver = links(box['given by'])[0] ?? plain(box['given by']);
  const trader = traderName.get(t.traderId) ?? '';
  if (norm(giver) !== norm(trader)) add('trader', `${t.name}: wiki ${giver || '-'} / tarkov.dev ${trader}`);
  // Previous quests
  const prevWiki = new Set(links(box.previous).map(norm));
  const prevTd = new Set(t.requires.map((r: J) => norm(titleOf(taskById.get(r.taskId)?.wiki) ?? taskById.get(r.taskId)?.name ?? r.taskId)));
  const onlyWiki = [...prevWiki].filter((x) => !prevTd.has(x));
  const onlyTd = [...prevTd].filter((x) => !prevWiki.has(x));
  if (onlyWiki.length || onlyTd.length) add('previous', `${t.name}: only wiki [${onlyWiki.join(', ')}] only tarkov.dev [${onlyTd.join(', ')}]`);
  // Loyalty level
  const llWiki = Number.parseInt(plain(box['ll requirement'] ?? ''), 10);
  const llTd = Math.max(0, ...t.traderRequirements.filter((r: J) => r.traderId === t.traderId && r.type === 'level').map((r: J) => r.value ?? 0));
  if (!Number.isNaN(llWiki) && llWiki !== (llTd || 1)) add('LL', `${t.name}: wiki LL${llWiki} / tarkov.dev LL${llTd || 1}${t.progress.length ? ` progress ${t.progress.map((p: J) => p.value).join(',')}` : ''}`);
  // LL quests vs the progress counter
  const llq = Number.parseInt(plain(box['ll quests'] ?? ''), 10);
  const progressValue = t.progress.find((p: J) => p.type === 'globalVariable')?.value;
  if (!Number.isNaN(llq) || progressValue !== undefined) {
    const same = !Number.isNaN(llq) && progressValue === llq;
    add(same ? 'LL quests = progress (same)' : 'LL quests vs progress (differ)', `${t.name}: wiki ${Number.isNaN(llq) ? '-' : llq} / tarkov.dev ${progressValue ?? '-'}`);
  }
  // Maps
  const mapsWiki = new Set(links(box.location).map(norm));
  const mapsTd = new Set([t.mapId, ...t.objectives.flatMap((o: J) => o.mapIds)].filter(Boolean).map((id: string) => norm(mapName.get(id) ?? id)));
  const mOnlyWiki = [...mapsWiki].filter((x) => !mapsTd.has(x) && x !== 'any');
  const mOnlyTd = [...mapsTd].filter((x) => !mapsWiki.has(x));
  if (mOnlyWiki.length || mOnlyTd.length) add('maps', `${t.name}: only wiki [${mOnlyWiki.join(', ')}] only tarkov.dev [${mOnlyTd.join(', ')}]`);
  // Kappa
  if (box.reqkappa !== undefined) {
    const k = /yes/i.test(plain(box.reqkappa));
    if (k !== t.kappa) add('kappa', `${t.name}: wiki ${plain(box.reqkappa)} / tarkov.dev ${t.kappa}`);
  }
  // Level mentions anywhere on the page
  const lvl = /(?:must be|reach|requires?|at least)\s+(?:\[\[)?level(?:\]\])?\s*(\d+)/i.exec(page.text);
  if (lvl) {
    levelHints.set(t.name, Number(lvl[1]));
    if (Number(lvl[1]) !== t.minLevel) add('level', `${t.name}: wiki ${lvl[1]} / tarkov.dev ${t.minLevel}`);
  }
}
out(`compare: ${parsed}/${td.length} quest pages with an infobox; level mentioned on ${levelHints.size} pages`);
out('infobox fields', Object.fromEntries([...fieldNames.entries()].sort((a, b) => b[1] - a[1])));
for (const [kind, lines] of Object.entries(diffs)) out(`diff ${kind}: ${lines.length}`, lines.slice(0, kind.startsWith('LL quests') ? 12 : 25));

// ---------- events ----------
const eventsPage = (await pages(['Events']))('Events');
if (eventsPage) {
  const lines = eventsPage.text.split('\n');
  const pastAt = lines.findIndex((l) => /describes past events/i.test(l));
  const sections: { name: string; date: string; line: number; quests: string[]; notes: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const h = /^==\s*([^=].*?)\s*\((\d{1,2} \w+ \d{4})\)\s*==\s*$/.exec(lines[i]);
    if (h) { sections.push({ name: h[1], date: h[2], line: i, quests: [], notes: [] }); continue; }
    const s = sections.at(-1);
    if (!s) continue;
    if (/quest/i.test(lines[i])) s.quests.push(...links(lines[i]).filter((l) => !/^(file|image|category):/i.test(l)));
    if (/only available|game mode|pve|pvp/i.test(lines[i])) s.notes.push(clip(plain(lines[i]), 160));
  }
  out(`events: ${sections.length} sections; "past events" marker at line ${pastAt}`);
  for (const s of sections.slice(0, 8)) {
    const active = pastAt < 0 || s.line < pastAt;
    const present = s.quests.map((q) => {
      const hits = Object.entries(snaps).filter(([, sn]) => sn.tasks.some((t: J) => norm(titleOf(t.wiki) ?? '') === norm(q) || norm(t.name) === norm(q))).map(([m]) => m);
      return `${q}${hits.length ? ` [${hits.join('+')}]` : ' [not in tarkov.dev]'}`;
    });
    out(`  event ${s.name} (${s.date}) line ${s.line} ${active ? 'ACTIVE' : 'past'}`, { notes: s.notes.slice(0, 3), quests: present.slice(0, 30) });
  }
}

// Current event content: Event content quest pages that are not Historical content.
const ev: string[] = [];
let cont: Record<string, string> = {};
for (let i = 0; i < 4; i++) {
  const r = await wiki({ action: 'query', list: 'categorymembers', cmtitle: 'Category:Event content', cmlimit: 'max', cmnamespace: '0', ...cont });
  ev.push(...(r?.query?.categorymembers ?? []).map((m: J) => m.title));
  if (!r?.continue) break;
  cont = r.continue;
}
const evPages = await pages(ev);
const currentEventQuests = ev.map((t) => evPages(t)).filter((p) => p && p.categories.includes('Quests') && !p.categories.includes('Historical content'));
out(`Event content: ${ev.length} pages; quests not historical: ${currentEventQuests.length}`, currentEventQuests.map((p) => {
  const inTd = tasks.some((t) => norm(titleOf(t.wiki) ?? '') === norm(p!.title));
  return `${p!.title}${inTd ? ' [in tarkov.dev]' : ''}`;
}).slice(0, 60));
out('done');
