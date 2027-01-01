// Temporary: prints what the data step built from the real wiki for the map made by hand and the
// quests that got places by hand after patch 1.4, so that the result can be read in the job's log.
import { readFileSync } from 'node:fs';

const maps = JSON.parse(readFileSync('public/data/maps.json', 'utf8'));
const pvp = JSON.parse(readFileSync('public/data/pvp.json', 'utf8'));
const file = (url) => (url ? decodeURIComponent(url.replace(/^.*\/images\/.\/..\//, '').replace(/\/revision.*$/, '')) : undefined);

console.log('[PLANS] ' + maps.plans.map((p) => `${p.mapId}:${p.markers.length}${p.hand ? ':hand' : ''}`).join(' '));
const plan = maps.plans.find((p) => p.mapId === 'end-of-the-line');
console.log('[PLAN] ' + JSON.stringify(plan && { ...plan, markers: plan.markers.length }));
const map = pvp.maps.find((m) => m.id === 'end-of-the-line');
console.log('[MAP] ' + JSON.stringify(map && { name: map.name, pictures: map.pictures, interactive: map.interactive }));
console.log('[EOTL-QUESTS] ' + JSON.stringify(pvp.tasks.filter((t) => t.mapId === 'end-of-the-line').map((t) => t.id)));
const QUESTS = [
  'risk-management',
  'the-guiding-hand-price-of-scientific-discovery',
  'junction-station',
  'strategic-reserve-reconnaissance',
  'the-guiding-hand-invitation',
  'suspicious-med-history',
  'lay-the-cable',
  'the-guiding-hand-failed-retreat',
  'the-guiding-hand-the-mark',
  'no-one-walks-away-from-this-business',
];
for (const id of QUESTS) {
  const task = pvp.tasks.find((t) => t.id === id);
  console.log(`[QUEST] ${id}: ${task ? `${task.name} (map ${task.mapId})` : 'MISSING'}`);
  console.log(`[OBJECTIVES] ${id} ` + JSON.stringify(task?.objectives.map((o) => o.description)));
  const pins = (maps.pins[id] ?? []).map((p) => ({ map: p.mapId, x: p.x, y: p.y, reason: p.reason, title: p.title, r: p.r, objective: p.objective, objectives: p.objectives, image: file(p.image) }));
  console.log(`[PINS] ${id} ${pins.length}`);
  for (const pin of pins) console.log(`[PIN] ${id} ` + JSON.stringify(pin));
}
