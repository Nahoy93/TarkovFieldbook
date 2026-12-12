/** Loads the snapshots the build wrote to public/data: one per game mode, and the maps every mode shares. */
import type { GameData, GameMode, MapData } from './types.ts';

const games = new Map<GameMode, Promise<GameData>>();
let maps: Promise<MapData> | null = null;

const json = async <T,>(file: string): Promise<T> => {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${file}?v=${__BUILD_ID__}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
};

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
