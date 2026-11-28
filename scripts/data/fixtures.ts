import type { GameData, GameMode, MapData } from '../../src/data/types.ts';
import wikiPages from '../../fixtures/wiki/pages.ts';
import { buildMapData } from './build-maps.ts';
import { buildSnapshot } from './build.ts';
import { fetchWiki, type WikiBundle } from './wiki.ts';
import { parseStoreText, storeGet } from './wiki-store.ts';

/** Sample wiki pages (fixtures/wiki/pages.ts), written like the real ones, served the way the wiki's API serves pages. */
export const fixtureWikiGet = () => storeGet(parseStoreText(wikiPages));

/** The sample pages, read the way the real wiki is read. */
export async function fixtureBundle(today: string, fetchedAt?: string): Promise<WikiBundle> {
  const wiki = await fetchWiki({ get: fixtureWikiGet(), pause: async () => {}, today });
  return fetchedAt ? { ...wiki, fetchedAt } : wiki;
}

/**
 * A snapshot of the sample pages, as `npm run data:fixtures` writes it: for tests, for development
 * without network and as a clearly marked fallback. It is not real game data.
 */
export async function fixtureSnapshot(mode: GameMode, today: string, fetchedAt?: string): Promise<GameData> {
  return buildSnapshot(await fixtureBundle(today, fetchedAt), mode, today, 'fixtures');
}

/** The map data of the sample pages (public/data/maps.json): not real game data either. */
export async function fixtureMapData(today: string): Promise<MapData> {
  return buildMapData(await fixtureBundle(today), 'fixtures');
}
