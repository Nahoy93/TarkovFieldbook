/**
 * Temporary, not part of the app: reads what a game update changed on the wiki in the places the app
 * keeps by hand, and prints it to the log of .github/workflows/probe-update.yml. It reads the wiki
 * the way the data step does (scripts/data/wiki.ts). Every line starts with its part in brackets, so
 * the log can be read part by part. To be taken out again before anything is merged.
 */
import { getJson } from '../../scripts/data/http.ts';
import { seasonRuns } from '../../scripts/data/wiki-pages.ts';
import { WIKI_AGENT, apiUrl } from '../../scripts/data/wiki.ts';
import { readWiki, snapshotOf } from '../../scripts/fetch-data.ts';
import type { GameMode } from '../../src/data/types.ts';

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const array = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 300));
const get = async (url: string) => {
  await pause();
  return getJson(url, { headers: { 'user-agent': WIKI_AGENT } });
};

/** Prints a text with its part before every line. */
function say(part: string, lines: string | string[]) {
  for (const line of Array.isArray(lines) ? lines : lines.split('\n')) console.log(`[${part}] ${line}`);
}

/** A page's text now ('' when there is no such page). */
async function textOf(title: string): Promise<string> {
  const response = await get(apiUrl({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', rvlimit: '1', titles: title }));
  const pages = array(isObject(response) && isObject(response.query) ? response.query.pages : []);
  const revision = pages.flatMap((page) => array(page.revisions))[0];
  const slots = revision && isObject(revision.slots) && isObject(revision.slots.main) ? revision.slots.main : {};
  return text(slots.content);
}

/** The lines that match, each with the lines around it. */
function around(page: string, pattern: RegExp, before = 2, after = 2): string[] {
  const lines = page.split('\n');
  const keep = new Set<number>();
  lines.forEach((line, i) => {
    if (pattern.test(line)) for (let k = i - before; k <= i + after; k++) if (k >= 0 && k < lines.length) keep.add(k);
  });
  const out: string[] = [];
  let last = -2;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i !== last + 1) out.push('  ...');
    out.push(`${i + 1}: ${(lines[i] ?? '').slice(0, 500)}`);
    last = i;
  }
  return out;
}

const NEW_MAP = 'end-of-the-line';

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const wiki = await readWiki({ log: (line) => say('WIKI', line) });

  // 1. The seasons as the data step reads them.
  for (const s of wiki.seasons)
    say('SEASON', `${s.title}: start ${s.start ?? '?'}, end ${s.end ?? '?'}, runs today: ${seasonRuns(s, today)}, ${s.quests.length} quests, ${s.modifiers.length} modifiers`);
  for (const s of wiki.seasons.filter((x) => seasonRuns(x, today))) {
    say('SEASON', `quests of ${s.title}: ${s.quests.join(' | ')}`);
    say('SEASON', s.modifiers.map((m) => `modifier ${m.name}: ${m.effect.slice(0, 200)}`));
  }

  // 2. The events of each mode, and the new map as the app gets it.
  const modes = (['pvp', 'pve', 'seasonal'] as GameMode[]).map((mode) => ({ mode, data: snapshotOf(wiki, mode, today, 'wiki') }));
  for (const { mode, data } of modes)
    for (const e of data.events ?? [])
      say('EVENTS', `${mode}: ${e.kind} ${e.name} (${e.id}), ${e.start ?? '?'} to ${e.end ?? '?'}, ${e.taskIds.length} quests, ${e.changes?.length ?? 0} changes, seasonal only: ${e.seasonalOnly}`);
  for (const { mode, data } of modes) {
    const map = data.maps.find((m) => m.id === NEW_MAP);
    say('EOTL-APP', `${mode}: ${JSON.stringify(map)?.slice(0, 3000) ?? 'no such map'}`);
    for (const task of data.tasks) {
      const all = JSON.stringify(task);
      if (!all.includes(NEW_MAP)) continue;
      say('EOTL-QUESTS', `${mode}: ${task.id} | ${task.name}`);
      for (const o of task.objectives) say('EOTL-QUESTS', `    ${JSON.stringify(o).slice(0, 420)}`);
    }
  }

  // 3. The story pages where the wiki changed them, as they read now.
  say('TICKET', around(await textOf('The Ticket'), /Fence|Eliminate 5|letter for the port|BTR Driver|Co-Op|Friendship|Scav Lands/i));
  say('BOREAS', around(await textOf('Boreas'), /poster|Paradigm|Seasonal|Intelligence Center/i));
  say('TOUR', around(await textOf('Tour'), /intercom|garrison|Guiding Hand|Seasonal/i));

  // 4. The season's page and the rest of the patch notes.
  for (const s of wiki.seasons.filter((x) => seasonRuns(x, today))) say('SEASON-TEXT', (await textOf(s.title)).slice(0, 7000));
  say('CHANGELOG2', (await textOf('Changelog')).slice(16000, 40000));
}

main().catch((error: unknown) => {
  console.error(`[FAILED] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  process.exitCode = 1;
});
