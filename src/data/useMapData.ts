import { useEffect, useState } from 'react';
import type { MapData } from './types.ts';

export type MapDataState = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; data: MapData };

let cache: Promise<MapData> | null = null;

/** Loads public/data/maps.json once; every mode shares it. A failed load is retried on the next call. */
export function loadMapData(): Promise<MapData> {
  if (!cache) {
    const pending = fetch(`${import.meta.env.BASE_URL}data/maps.json?v=${__BUILD_ID__}`).then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as MapData;
    });
    pending.catch(() => {
      cache = null;
    });
    cache = pending;
  }
  return cache;
}

export function useMapData(): MapDataState & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; state: MapDataState }>({ attempt: -1, state: { status: 'loading' } });

  useEffect(() => {
    let active = true;
    loadMapData().then(
      (data) => active && setResult({ attempt, state: { status: 'ready', data } }),
      (error: unknown) =>
        active && setResult({ attempt, state: { status: 'error', error: error instanceof Error ? error.message : String(error) } }),
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  const state: MapDataState = result.attempt === attempt ? result.state : { status: 'loading' };
  return { ...state, retry: () => setAttempt((a) => a + 1) };
}
