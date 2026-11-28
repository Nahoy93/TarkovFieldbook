import type { HideoutLevel, HideoutStation, Task } from '../data/types.ts';

/** Small builders for tests. */
export function makeTask(id: string, extra: Partial<Task> = {}): Task {
  return {
    id,
    name: id,
    traderId: 'prapor',
    mapId: null,
    minLevel: 1,
    faction: 'any',
    kappa: false,
    lightkeeper: false,
    requires: [],
    traderRequirements: [],
    progress: [],
    keys: [],
    objectives: [],
    rewards: { xp: 0, standing: [], items: [], offers: [], skills: [], traders: [] },
    ...extra,
  };
}

export function makeLevel(level: number, extra: Partial<HideoutLevel> = {}): HideoutLevel {
  return { level, constructionTime: 0, items: [], stations: [], skills: [], traders: [], ...extra };
}

export function makeStation(id: string, levels: HideoutLevel[]): HideoutStation {
  return { id, name: id, levels };
}

export const item = (id: string, name = id) => ({ id, name });
