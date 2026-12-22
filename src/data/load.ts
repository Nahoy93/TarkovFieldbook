/** Loads the snapshots the build wrote to public/data: one per game mode, and the maps and items every mode shares. */
import { gameIdTable } from './gameIds.ts';
import type { GameData, GameMode, ItemData, MapData } from './types.ts';

const games = new Map<GameMode, Promise<GameData>>();
let maps: Promise<MapData> | null = null;
let items: Promise<ItemData> | null = null;

/** The data files asked for so far, by address. */
const asked = new Set<string>();

const json = async <T,>(file: string): Promise<T> => {
  const url = `${import.meta.env.BASE_URL}data/${file}?v=${__BUILD_ID__}`;
  asked.add(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
};

/**
 * Asks once more for the data files read so far, for the service worker to save them (app/pwa.ts).
 * On a first visit they are read before the worker is there, and the app could not start without a
 * network until the visit after. The browser has them still, so nothing is downloaded twice.
 */
export function saveLoadedData(): void {
  for (const url of asked)
    void fetch(url).then(
      (response) => response.arrayBuffer(),
      () => undefined,
    );
}

/** Loads public/data/<mode>.json once per mode. A failed load is retried on the next call. */
export function loadGameData(mode: GameMode): Promise<GameData> {
  let pending = games.get(mode);
  if (!pending) {
    pending = json<GameData>(`${mode}.json`);
    pending.catch(() => games.delete(mode));
    games.set(mode, pending);
  }
  return pending;
}

/** Loads public/data/maps.json once. A failed load is retried on the next call. */
export function loadMapData(): Promise<MapData> {
  if (!maps) {
    const pending = json<MapData>('maps.json');
    pending.catch(() => {
      maps = null;
    });
    maps = pending;
  }
  return maps;
}

/** Loads public/data/items.json once. A failed load is retried on the next call. */
export function loadItemData(): Promise<ItemData> {
  if (!items) {
    const pending = json<ItemData>('items.json');
    pending.catch(() => {
      items = null;
    });
    items = pending;
  }
  return items;
}

let gameIds: Promise<Record<string, string> | undefined> | null = null;

/**
 * The game's quest ids → the wiki's (public/data/game-ids.json), for reading the logs; nothing when
 * the file is missing or is not one. Loaded once; a failed load is retried on the next call.
 */
export function loadGameIds(): Promise<Record<string, string> | undefined> {
  if (!gameIds) {
    const pending = json<unknown>('game-ids.json').then(gameIdTable);
    gameIds = pending.catch(() => {
      gameIds = null;
      return undefined;
    });
  }
  return gameIds;
}
