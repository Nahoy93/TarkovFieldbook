/**
 * Temporary, not part of the app: which guide pictures that have places (scripts/data/guide-places.json)
 * the wiki has uploaded anew since the places were made, and which of them no guide shows now.
 *
 *   node .github/probe/replaced.mjs out/candidates.json 20261129
 */
import { readFileSync } from 'node:fs';

const [path, since] = process.argv.slice(2);
const key = (name) => decodeURIComponent(name).replace(/_/g, ' ').trim().toLowerCase();
const guide = JSON.parse(readFileSync('scripts/data/guide-places.json', 'utf8')).pictures;
const data = JSON.parse(readFileSync(path, 'utf8'));
let withPlaces = 0;
const later = [];
for (const p of data.pictures) {
  const entry = guide[key(p.file)];
  if (!entry) continue;
  withPlaces++;
  const cb = /[?&]cb=(\d+)/.exec(p.url)?.[1];
  if (!cb || Number(cb.slice(0, 8)) >= Number(since)) later.push(`${p.file} | uploaded ${cb ?? 'unknown'} | ${entry.map} | places ${JSON.stringify(entry.places)} | quests ${p.quests.join(', ')}`);
}
console.log(`[REPLACED] ${withPlaces} of ${data.pictures.length} candidate pictures have places; ${later.length} of them were uploaded on or after ${since}`);
for (const line of later) console.log(`[REPLACED] ${line}`);
const shown = new Set(data.pictures.map((p) => key(p.file)));
const gone = Object.keys(guide).filter((k) => !shown.has(k));
console.log(`[REPLACED] ${gone.length} of ${Object.keys(guide).length} pictures with places are not among the candidates now${gone.length ? `: ${gone.join(' | ')}` : ''}`);
