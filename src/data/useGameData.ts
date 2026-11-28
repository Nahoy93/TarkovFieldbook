import { useEffect, useState } from 'react';
import type { GameData, GameMode, GameMap, HideoutStation, Task, Trader } from './types.ts';

export type DataState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; data: GameData };

const cache = new Map<GameMode, Promise<GameData>>();

/** Loads public/data/<mode>.json once per mode. A failed load is retried on the next call. */
export function loadGameData(mode: GameMode): Promise<GameData> {
  let pending = cache.get(mode);
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}data/${mode}.json?v=${__BUILD_ID__}`).then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as GameData;
    });
    pending.catch(() => cache.delete(mode));
    cache.set(mode, pending);
  }
  return pending;
}

export function useGameData(mode: GameMode): DataState & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const key = `${mode}:${attempt}`;
  const [result, setResult] = useState<{ key: string; state: DataState }>({ key: '', state: { status: 'loading' } });

  useEffect(() => {
    let active = true;
    loadGameData(mode).then(
      (data) => active && setResult({ key, state: { status: 'ready', data } }),
      (error: unknown) =>
        active && setResult({ key, state: { status: 'error', error: error instanceof Error ? error.message : String(error) } }),
    );
    return () => {
      active = false;
    };
  }, [mode, key]);

  const state: DataState = result.key === key ? result.state : { status: 'loading' };
  return { ...state, retry: () => setAttempt((a) => a + 1) };
}

export interface Lookups {
  tasks: Map<string, Task>;
  traders: Map<string, Trader>;
  maps: Map<string, GameMap>;
  stations: Map<string, HideoutStation>;
  traderName: (id: string) => string;
  mapName: (id: string | null) => string | undefined;
  taskName: (id: string) => string;
  stationName: (id: string) => string;
}

export function makeLookups(data: GameData): Lookups {
  const tasks = new Map(data.tasks.map((t) => [t.id, t]));
  const traders = new Map(data.traders.map((t) => [t.id, t]));
  const maps = new Map(data.maps.map((m) => [m.id, m]));
  const stations = new Map(data.hideout.map((s) => [s.id, s]));
  return {
    tasks,
    traders,
    maps,
    stations,
    traderName: (id) => traders.get(id)?.name ?? id,
    mapName: (id) => (id ? (maps.get(id)?.name ?? id) : undefined),
    taskName: (id) => tasks.get(id)?.name ?? id,
    stationName: (id) => stations.get(id)?.name ?? id,
  };
}
