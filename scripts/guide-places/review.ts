/**
 * The review view for the objectives' places: a small server on this computer that shows, quest by
 * quest, the pins and guide pictures of each map where an objective has no place of its own, with
 * the objectives the words propose, and saves what you approve to scripts/data/objective-places.json.
 * Reads public/data, so run `npm run data` first; run it again afterwards to see the result in the app.
 *
 *   npm run places:review              the view, at http://localhost:5199
 *   npm run places:review -- --list    the same cases as text
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameData, MapData } from '../../src/data/types.ts';
import type { ObjectivePlace, ObjectivePlaces } from '../data/objective-places.ts';
import { reviewCases, type ReviewCase } from './proposals.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const DATA = join(ROOT, 'public', 'data');
const FILE = join(ROOT, 'scripts', 'data', 'objective-places.json');
const PORT = 5199;
/** The addresses the page is opened at: requests that name another host or come from another site are refused. */
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];

export interface PlacesFile {
  about: string;
  made: string;
  quests: ObjectivePlaces;
}

/** What the page saves: all the approved places of one quest on one map. */
export interface Saved {
  quest: string;
  map: string;
  places: ObjectivePlace[];
}

const isText = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const optional = (value: unknown, check: (v: unknown) => boolean) => value === undefined || check(value);

/** Whether a body from the page is a save, with places that have what the data step needs. */
export function isSaved(body: unknown): body is Saved {
  const b = body as Saved;
  return (
    !!b &&
    isText(b.quest) &&
    isText(b.map) &&
    Array.isArray(b.places) &&
    b.places.every(
      (p) =>
        !!p &&
        p.map === b.map &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        Array.isArray(p.objectives) &&
        p.objectives.length > 0 &&
        p.objectives.every(isText) &&
        isText(p.why) &&
        optional(p.r, (r) => typeof r === 'number' && r > 0 && r < 10_000) &&
        optional(p.title, isText) &&
        optional(p.picture, isText),
    )
  );
}

/** A place as the file keeps it: whole map units, its fields in one order, nothing else. */
const tidy = (p: ObjectivePlace): ObjectivePlace => ({
  map: p.map,
  x: Math.round(p.x),
  y: Math.round(p.y),
  objectives: p.objectives.map((o) => o.trim()),
  ...(p.r ? { r: Math.round(p.r) } : {}),
  ...(p.title?.trim() ? { title: p.title.trim() } : {}),
  ...(p.picture?.trim() ? { picture: p.picture.trim() } : {}),
  why: p.why.trim(),
});

/**
 * The places file with one quest's places on one map replaced by those saved (none: removed), the
 * quests in order and the date of the change.
 */
export function savePlaces(file: PlacesFile, saved: Saved, today: string): PlacesFile {
  const list = [...(file.quests[saved.quest] ?? []).filter((p) => p.map !== saved.map), ...saved.places.map(tidy)];
  const quests: ObjectivePlaces = { ...file.quests, [saved.quest]: list };
  if (!list.length) delete quests[saved.quest];
  return { ...file, made: today, quests: Object.fromEntries(Object.entries(quests).sort(([a], [b]) => a.localeCompare(b))) };
}

const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const readFile = (): PlacesFile => read<PlacesFile>(FILE);
const readMaps = () => read<MapData>(join(DATA, 'maps.json'));
const modes = (): GameData[] => ['pvp.json', 'pve.json', 'seasonal.json'].filter((f) => existsSync(join(DATA, f))).map((f) => read<GameData>(join(DATA, f)));

export interface Plan {
  image: string;
  width: number;
  height: number;
  name: string;
}

function cases(all: boolean): { cases: ReviewCase[]; plans: Record<string, Plan> } {
  const maps = readMaps();
  const data = modes();
  const names = new Map(data.flatMap((d) => d.maps.map((m) => [m.id, m.name] as const)));
  return {
    cases: reviewCases(maps, data, readFile().quests, all),
    plans: Object.fromEntries(maps.plans.map((p) => [p.mapId, { image: p.image, width: p.width, height: p.height, name: names.get(p.mapId) ?? p.mapId }])),
  };
}

/** A save for a quest and a map the data has. */
const known = (saved: Saved) => readMaps().plans.some((p) => p.mapId === saved.map) && modes().some((d) => d.tasks.some((t) => t.id === saved.quest));

function send(res: ServerResponse, status: number, type: string, body: string) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
}

async function body(req: IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 1_000_000) throw new Error('too large');
  }
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function serve() {
  const server = createServer((req, res) => {
    void (async () => {
      try {
        // Only this computer's own page: another host name (a site that points its name here) or another site's page gets nothing.
        if (!HOSTS.includes(req.headers.host ?? '')) return send(res, 403, 'text/plain', 'Open the view at http://localhost:5199');
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
        if (req.method === 'GET' && url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', readFileSync(join(HERE, 'review.html'), 'utf8'));
        if (req.method === 'GET' && url.pathname === '/cases') return send(res, 200, 'application/json', JSON.stringify(cases(url.searchParams.has('all'))));
        if (req.method === 'POST' && url.pathname === '/save') {
          const origin = req.headers.origin;
          if (origin && !HOSTS.some((host) => origin === `http://${host}`)) return send(res, 403, 'text/plain', 'Only the view saves.');
          const saved = await body(req);
          if (!isSaved(saved)) return send(res, 400, 'text/plain', 'Every place needs at least one objective and a why.');
          if (!known(saved)) return send(res, 400, 'text/plain', `The data has no quest ${saved.quest} or no map ${saved.map}.`);
          writeFileSync(FILE, `${JSON.stringify(savePlaces(readFile(), saved, new Date().toISOString().slice(0, 10)), null, 2)}\n`);
          console.log(`Saved ${saved.places.length} places for ${saved.quest} on ${saved.map}.`);
          return send(res, 200, 'application/json', JSON.stringify({ saved: saved.places.length }));
        }
        send(res, 404, 'text/plain', 'Not found');
      } catch (error) {
        send(res, 500, 'text/plain', error instanceof Error ? error.message : String(error));
      }
    })();
  });
  server.listen(PORT, '127.0.0.1', () => console.log(`The review view: http://localhost:${PORT} (Ctrl C stops it)`));
}

function list() {
  const { cases: all } = cases(process.argv.includes('--all'));
  const at = (list: number[]) => (list.length ? list.map((i) => i + 1).join(', ') : '-');
  for (const c of all) {
    console.log(`\n${c.map} | ${c.name} (${c.quest})`);
    for (const o of c.objectives) if (o.state) console.log(`  ${o.index + 1}. ${o.state.padEnd(7)} ${o.text}`);
    c.pins.forEach((p, k) =>
      console.log(
        `  pin ${k + 1} ${p.reason}: ${p.title} @${p.x},${p.y} now ${at(p.now)}${p.approved ? ' (approved)' : ''} offers ${at(p.offers)} proposed ${at(p.proposed)}${p.words.length ? ` (${p.words.join(', ')})` : ''}`,
      ),
    );
    for (const { place, at: objectives } of c.loose) console.log(`  approved, no pin: @${place.x},${place.y} objectives ${at(objectives)}`);
  }
  console.log(`\n${all.length} quests on a map to review.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--list')) list();
  else serve();
}
