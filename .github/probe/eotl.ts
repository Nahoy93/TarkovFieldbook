/**
 * Temporary, not part of the app: prints what the wiki says about the quests on End of the Line (their
 * objectives and pictures in the data, and the text of their pages), and saves the map's picture for
 * the next step to print. It reads the wiki the way the data step does.
 *
 *   node .github/probe/eotl.ts out/eotl.png
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { getJson } from '../../scripts/data/http.ts';
import { WIKI_AGENT, apiUrl } from '../../scripts/data/wiki.ts';

const MAP = 'end-of-the-line';
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 300));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const read = (name: string): any => JSON.parse(readFileSync(`public/data/${name}`, 'utf8'));

const maps = read('maps.json');
const titles: string[] = [];
const seen = new Set<string>();
for (const mode of ['pvp', 'seasonal']) {
  for (const task of read(`${mode}.json`).tasks) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const on = task.mapId === MAP || task.objectives.some((o: any) => o.mapIds.includes(MAP));
    if (!on || seen.has(task.id)) continue;
    seen.add(task.id);
    const title = task.wiki ? decodeURIComponent(String(task.wiki).split('/wiki/')[1] ?? task.name).replace(/_/g, ' ') : task.name;
    titles.push(title);
    console.log(`[EOTL-QUEST] ${mode}: ${task.id} | ${task.name} | page "${title}" | map ${task.mapId ?? '-'} | trader ${task.traderId}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    task.objectives.forEach((o: any, i: number) => console.log(`[EOTL-QUEST]     ${i}: ${o.description} | maps ${o.mapIds.join(', ') || '-'}`));
    for (const pin of maps.pins[task.id] ?? []) console.log(`[EOTL-QUEST]     pin ${pin.mapId} ${pin.x},${pin.y} ${pin.reason} "${pin.title}" objective ${pin.objective ?? pin.objectives ?? '-'}`);
    for (const picture of maps.pictures[task.id] ?? []) console.log(`[EOTL-QUEST]     picture ${picture.caption ?? ''} | ${picture.mapId ?? '-'} | ${decodeURIComponent(/\/([^/]+)\/revision\//.exec(picture.url)?.[1] ?? picture.url)}`);
  }
}

const map = read('pvp.json').maps.find((m: { id: string }) => m.id === MAP);
console.log(`[EOTL-MAP] ${JSON.stringify({ ...map, keys: undefined })}`);

for (const title of titles) {
  await pause();
  const response = (await getJson(apiUrl({ action: 'query', prop: 'revisions', rvprop: 'timestamp|content', rvslots: 'main', rvlimit: '1', titles: title }), {
    headers: { 'user-agent': WIKI_AGENT },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  })) as any;
  const revision = response?.query?.pages?.[0]?.revisions?.[0];
  const text: string = revision?.slots?.main?.content ?? '';
  console.log(`[EOTL-PAGE] ===== ${title} (${revision?.timestamp ?? 'no such page'}) =====`);
  for (const line of text.split('\n')) console.log(`[EOTL-PAGE] ${line.length > 1200 ? `${line.slice(0, 1200)}…` : line}`);
}

const out = process.argv[2];
const url: string | undefined = map?.pictures?.[0]?.url;
if (out && url) {
  await pause();
  const response = await fetch(url, { headers: { 'user-agent': WIKI_AGENT } });
  const bytes = Buffer.from(await response.arrayBuffer());
  writeFileSync(out, bytes);
  console.log(`[EOTL-PIC] ${url} | ${response.status} ${response.headers.get('content-type')} | ${bytes.length} bytes`);
}
