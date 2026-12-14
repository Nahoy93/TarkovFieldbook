import type { GameData } from './types.ts';

/** The data is refreshed every night: older than this many days, the nightly run has stopped. */
export const STALE_DAYS = 3;

/** How many whole days old the wiki data is when it is stale, otherwise null (sample data is never stale). */
export function staleDays(meta: Pick<GameData['meta'], 'source' | 'fetchedAt'>, now = Date.now()): number | null {
  if (meta.source !== 'wiki') return null;
  const days = Math.floor((now - Date.parse(meta.fetchedAt)) / 86_400_000);
  return days > STALE_DAYS ? days : null;
}
