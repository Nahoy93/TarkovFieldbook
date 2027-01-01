/**
 * Temporary, not part of the app: keeps only the named pictures in the list that
 * scripts/guide-places/candidates.ts wrote, and prints what the data has about their quests and maps.
 *
 *   node .github/probe/only.mjs out/candidates.json "<file name>" ...
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [path, ...wanted] = process.argv.slice(2);
const key = (name) => decodeURIComponent(name).replace(/_/g, ' ').trim().toLowerCase();
const keep = new Set(wanted.map(key));
const data = JSON.parse(readFileSync(path, 'utf8'));
const all = data.pictures.length;
data.pictures = data.pictures.filter((p) => keep.has(key(p.file)));
writeFileSync(path, JSON.stringify(data));
console.log(`[ONLY] ${data.pictures.length} of ${all} pictures kept`);
for (const name of keep) if (!data.pictures.some((p) => key(p.file) === name)) console.log(`[ONLY] not among the candidates: ${name}`);
for (const p of data.pictures) console.log(`[ONLY] ${p.file} | maps ${p.maps.join(', ')} | quests ${p.quests.join(', ')} | captions ${p.captions.join(' / ')}`);

// What the data has about the quests of these pictures: their objectives and the pins they have now.
const read = (name) => JSON.parse(readFileSync(`public/data/${name}`, 'utf8'));
const maps = read('maps.json');
const quests = new Set(data.pictures.flatMap((p) => p.quests));
const seen = new Set();
for (const mode of ['pvp', 'seasonal']) {
  for (const task of read(`${mode}.json`).tasks) {
    if (!quests.has(task.id) || seen.has(task.id)) continue;
    seen.add(task.id);
    console.log(`[QUEST] ${mode}: ${task.id} | ${task.name} | map ${task.mapId ?? '-'}`);
    task.objectives.forEach((o, i) => console.log(`[QUEST]     ${i}: ${o.description} | maps ${o.mapIds.join(', ') || '-'}`));
    for (const pin of maps.pins[task.id] ?? [])
      console.log(`[QUEST]     pin ${pin.mapId} ${pin.x},${pin.y} ${pin.reason} "${pin.title}" objective ${pin.objective ?? pin.objectives ?? '-'}${pin.r ? ` r ${pin.r}` : ''}`);
    for (const picture of maps.pictures[task.id] ?? []) console.log(`[QUEST]     picture ${picture.caption ?? ''} | ${picture.mapId ?? '-'} | ${picture.url.slice(0, 160)}`);
  }
}
// The exits and transits of the maps these pictures may show, to check places against.
const mapIds = new Set(data.pictures.flatMap((p) => p.maps));
for (const plan of maps.plans) {
  if (!mapIds.has(plan.mapId)) continue;
  console.log(`[PLAN] ${plan.mapId}: ${plan.width}x${plan.height} ${plan.image.slice(0, 140)}`);
  for (const m of plan.markers) if (/exit|transit/i.test(m.kind)) console.log(`[PLAN]     ${m.kind} "${m.title}" ${m.x},${m.y}`);
}
