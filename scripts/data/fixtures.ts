import type { GameData, GameMode } from '../../src/data/types.ts';
import hideoutStations from '../../fixtures/raw/hideoutStations.json' with { type: 'json' };
import maps from '../../fixtures/raw/maps.json' with { type: 'json' };
import tasks from '../../fixtures/raw/tasks.json' with { type: 'json' };
import traders from '../../fixtures/raw/traders.json' with { type: 'json' };
import wikiPages from '../../fixtures/wiki/pages.ts';
import { normalizeGameData } from './normalize.ts';
import { DATA_LANG } from './json-api.ts';
import { applyWiki, fetchWiki, wikiTitles } from './wiki.ts';
import { parseStoreText, storeGet } from './wiki-store.ts';

/**
 * Sample data in the raw tarkov.dev format (fixtures/raw), used for tests, for development
 * without network and as a clearly marked fallback. It is not real game data.
 */
export function fixtureData(mode: GameMode, fetchedAt = new Date().toISOString()): GameData {
  return normalizeGameData(
    { tasks, traders, hideoutStations, maps },
    { mode, source: 'fixtures', lang: DATA_LANG, fetchedAt, parts: {} },
  );
}

/** Sample wiki pages (fixtures/wiki/pages.ts), written like the real ones, served the way the wiki's API serves pages. */
export const fixtureWikiGet = () => storeGet(parseStoreText(wikiPages));

/** A sample snapshot with the sample wiki applied, as `npm run data:fixtures` writes it. */
export async function fixtureSnapshot(mode: GameMode, today: string, fetchedAt?: string): Promise<GameData> {
  const data = fixtureData(mode, fetchedAt);
  const { quests, locations } = wikiTitles(data);
  const wiki = await fetchWiki(quests, locations, { get: fixtureWikiGet(), pause: async () => {}, today });
  return applyWiki(data, { ...wiki, fetchedAt: fetchedAt ?? wiki.fetchedAt }, today);
}
