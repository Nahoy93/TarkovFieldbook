/**
 * Temporary research step (removed before merging): records live data for offline work.
 * Writes research-out/pvp.base.json and pve.base.json (tarkov.dev, before the wiki step) and
 * research-out/wiki-store.json (every quest page plus the Events, Hideout, season and location
 * pages) in the format scripts/data/wiki-store.ts serves.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { getJson } from '../scripts/data/http.ts';
import { WIKI_AGENT, categoryMembers, fetchPages, wikiTitles } from '../scripts/data/wiki.ts';
import { fetchLive } from '../scripts/fetch-data.ts';

mkdirSync('research-out', { recursive: true });
const pvp = await fetchLive('pvp');
const pve = await fetchLive('pve');
writeFileSync('research-out/pvp.base.json', JSON.stringify(pvp));
writeFileSync('research-out/pve.base.json', JSON.stringify(pve));

const get = (url: string) => getJson(url, { headers: { 'user-agent': WIKI_AGENT } });
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 300));
const quests = await categoryMembers(get, 'Category:Quests', pause);
const seasons = await categoryMembers(get, 'Category:Seasons', pause);
const titles = [pvp, pve].map(wikiTitles);
const aliases = new Map<string, string>();
const pages = await fetchPages(
  get,
  ['Events', 'Hideout', ...seasons, ...titles.flatMap((t) => t.locations), ...quests, ...titles.flatMap((t) => t.quests)],
  aliases,
  pause,
);
const redirects = [...aliases]
  .filter(([from, to]) => from !== to)
  .map(([from, to]) => ({ from, to: pages.get(to)?.title ?? to }));
writeFileSync('research-out/wiki-store.json', JSON.stringify({ pages: [...pages.values()], redirects }));
console.log(`recorded ${pages.size} wiki pages (${quests.length} in Category:Quests, seasons: ${seasons.join(', ')}), ${redirects.length} redirects`);
