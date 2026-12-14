import type { GameData, GameMode, ItemData, MapData } from '../../src/data/types.ts';
import wikiPages from '../../fixtures/wiki/pages.ts';
import { buildItemData } from './build-items.ts';
import { buildMapData, type GuidePlaces } from './build-maps.ts';
import { buildSnapshot } from './build.ts';
import { buildGameIds, type GameIds, type GameTask } from './game-ids.ts';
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

/** A place marked in a guide picture of the sample pages (the real ones: scripts/data/guide-places.json). */
export const FIXTURE_GUIDE_PLACES: GuidePlaces = { 'checking map.png': { map: 'customs', places: [[1180, 1610, 90]] } };

/** When the sample guide places were "made". */
export const FIXTURE_GUIDE_MADE = '2026-11-29';

/** The map data of the sample pages (public/data/maps.json): not real game data either. */
export async function fixtureMapData(today: string): Promise<MapData> {
  return buildMapData(await fixtureBundle(today), 'fixtures', FIXTURE_GUIDE_PLACES, {}, FIXTURE_GUIDE_MADE);
}

/** Where the sample items are found, and their crafts and trades (public/data/items.json): not real game data either. */
export async function fixtureItemData(today: string): Promise<ItemData> {
  return buildItemData(await fixtureBundle(today), 'fixtures');
}

/**
 * What tarkov.dev answers for the sample quests that the id table lacks: made-up ids, not the game's.
 * One is found by its wiki link, one by its name, and one is no quest of the samples.
 */
export const FIXTURE_GAME_TASKS: GameTask[] = [
  { id: 'f00000000000000000000001', name: 'Checking', wikiLink: 'https://escapefromtarkov.fandom.com/wiki/Checking' },
  { id: 'f00000000000000000000002', name: 'BP Depot' },
  { id: 'f00000000000000000000003', name: 'An old quest', wikiLink: 'https://escapefromtarkov.fandom.com/wiki/An_old_quest' },
];

/** The game ids of the sample pages (public/data/game-ids.json), from the id table (`table`) and FIXTURE_GAME_TASKS. */
export async function fixtureGameIds(today: string, table: Record<string, string>): Promise<GameIds> {
  const wiki = await fixtureBundle(today);
  const quests = (['pvp', 'pve', 'seasonal'] as const).flatMap((mode) => buildSnapshot(wiki, mode, today, 'fixtures').tasks);
  const { ids } = await buildGameIds({ quests, table, wiki, tasks: FIXTURE_GAME_TASKS, fetchedAt: wiki.fetchedAt, log: () => {}, warn: () => {} });
  return ids;
}
