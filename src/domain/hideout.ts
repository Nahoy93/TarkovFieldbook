import type { HideoutLevel, HideoutStation } from '../data/types.ts';

/** Built level per station id. Missing means not built (0). */
export type StationLevels = Record<string, number>;

export interface StationState {
  station: HideoutStation;
  current: number;
  max: number;
  next?: HideoutLevel;
  /** Station levels the next level needs that are not built yet. */
  missing: { stationId: string; level: number }[];
}

export function maxLevel(station: HideoutStation): number {
  return station.levels.reduce((max, l) => Math.max(max, l.level), 0);
}

export function builtLevel(station: HideoutStation, levels: StationLevels): number {
  const value = levels[station.id] ?? 0;
  return Math.min(Math.max(0, Math.floor(value)), maxLevel(station));
}

export function remainingLevels(station: HideoutStation, levels: StationLevels): HideoutLevel[] {
  const current = builtLevel(station, levels);
  return station.levels.filter((l) => l.level > current);
}

export function stationState(station: HideoutStation, stations: HideoutStation[], levels: StationLevels): StationState {
  const current = builtLevel(station, levels);
  const next = remainingLevels(station, levels)[0];
  const byId = new Map(stations.map((s) => [s.id, s]));
  const missing = (next?.stations ?? []).filter((req) => {
    const other = byId.get(req.stationId);
    return !other || builtLevel(other, levels) < req.level;
  });
  return { station, current, max: maxLevel(station), next, missing };
}

/**
 * The skill levels a hideout level needs that the player does not have. Skills count only once the
 * player has entered one: before that nothing is missing.
 */
export function missingSkills(needs: { name: string; level: number }[], skills: Record<string, number>): { name: string; level: number }[] {
  if (!Object.keys(skills).length) return [];
  return needs.filter((r) => (skills[r.name] ?? 0) < r.level);
}
