import type { GameData, GameMode } from '../../src/data/types.ts';
import hideoutStations from '../../fixtures/raw/hideoutStations.json' with { type: 'json' };
import maps from '../../fixtures/raw/maps.json' with { type: 'json' };
import tasks from '../../fixtures/raw/tasks.json' with { type: 'json' };
import traders from '../../fixtures/raw/traders.json' with { type: 'json' };
import { normalizeGameData } from './normalize.ts';
import { DATA_LANG } from './json-api.ts';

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
