/**
 * "New in the data": which days of quest changes (meta.changes, see scripts/data/compare.ts) the
 * player has seen. Remembered in this browser only, like the backup reminder.
 */
import type { DataChanges } from '../data/types.ts';
import { hasProgress, savedState } from './backup.ts';
import { local } from './safe.ts';

const SEEN = 'tarkovfieldbook.changesSeen';

/**
 * The days the player has not seen yet. The first time, someone who tracks progress sees the newest
 * day; for anyone else the past counts as seen, so a new player is not shown what changed before.
 */
export function unseenChanges(changes: DataChanges[] | undefined): DataChanges[] {
  if (!changes?.length) return [];
  const seen = local.get(SEEN);
  if (!seen) {
    if (hasProgress(savedState())) return changes.slice(0, 1);
    local.set(SEEN, changes[0].date);
    return [];
  }
  return changes.filter((c) => c.date > seen);
}

export const markChangesSeen = (changes: DataChanges[]) => {
  if (changes[0]) local.set(SEEN, changes[0].date);
};
