import type { GameMode } from '../data/types.ts';
import type { TaskMark } from '../domain/quests.ts';
import type { Profile, SavedState } from './profile.ts';

/**
 * Progress saved before the data came from the wiki (saved state and export version 1) uses
 * tarkov.dev's ids, the game's own: "5936d90786f7742b1420ba5b" for Debut. legacy-ids.json gives
 * the wiki-based id for each of them ("debut"). It was made once, from the last tarkov.dev data
 * and the wiki: quests by the wiki page tarkov.dev linked to, items by the game id on their wiki
 * page, traders and stations by name. Quests the wiki lists as removed from the game have none.
 */
export interface LegacyIds {
  tasks: Record<string, string>;
  traders: Record<string, string>;
  stations: Record<string, string>;
  items: Record<string, string>;
}

/** The record under the new ids. Where two old ids became one, `pick` keeps one value. */
function renamed<T>(record: Record<string, T>, ids: Record<string, string>, pick: (a: T, b: T) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(record)) {
    const id = ids[key] ?? key;
    out[id] = id in out ? pick(out[id], value) : value;
  }
  return out;
}

/** An item need key ("id", "any:id,id", each optionally with ":fir"; see ItemNeed.key) with the new item ids. */
export function renameNeedKey(key: string, items: Record<string, string>): string {
  const fir = key.endsWith(':fir');
  const base = fir ? key.slice(0, -':fir'.length) : key;
  const id = base.startsWith('any:')
    ? `any:${base
        .slice('any:'.length)
        .split(',')
        .map((item) => items[item] ?? item)
        .sort()
        .join(',')}`
    : (items[base] ?? base);
  return fir ? `${id}:fir` : id;
}

const firstDone = (a: TaskMark, b: TaskMark): TaskMark => (a === 'done' || b === 'done' ? 'done' : a);

export function migrateProfile(profile: Profile, ids: LegacyIds): Profile {
  return {
    ...profile,
    tasks: renamed(profile.tasks, ids.tasks, firstDone),
    hideout: renamed(profile.hideout, ids.stations, Math.max),
    traders: renamed(profile.traders, ids.traders, Math.max),
    items: renamed(profile.items, Object.fromEntries(Object.keys(profile.items).map((key) => [key, renameNeedKey(key, ids.items)])), Math.max),
  };
}

/** Version 1 progress with the wiki's ids. The id table is loaded only then, so it stays out of the app's bundle. */
export async function migrateState(state: SavedState): Promise<SavedState> {
  const { default: ids } = await import('./legacy-ids.json');
  const profiles = Object.fromEntries(
    Object.entries(state.profiles).map(([mode, profile]) => [mode, migrateProfile(profile, ids)]),
  ) as Record<GameMode, Profile>;
  return { ...state, profiles };
}
