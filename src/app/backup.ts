/**
 * Keeping progress safe: a copy as a file, a reminder to make one now and then, and asking the
 * browser to keep the saved data (Safari can clear a site's storage after seven days without a visit).
 * None of this is part of the saved progress: it is remembered in this browser only.
 */
import { exportState, type SavedState } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { local } from './safe.ts';

const LAST = 'tarkovfieldbook.backupAt';
const SNOOZE = 'tarkovfieldbook.backupSnooze';
const REMIND = 'tarkovfieldbook.backupReminder';
const DAY = 86_400_000;
/** How often the overview reminds the player to save a copy. */
export const BACKUP_DAYS = 14;

export const savedState = (): SavedState => {
  const { settings, profiles } = useStore.getState();
  return { settings, profiles };
};

/** Downloads every mode's progress and the settings as a file, and remembers when. */
export function downloadBackup(now = new Date()) {
  const blob = new Blob([exportState(savedState(), now)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tarkovfieldbook-${now.toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  local.set(LAST, String(now.getTime()));
  void keepStorage();
}

/** When the last copy was saved in this browser (ms), or 0. */
export const lastBackup = () => Number(local.get(LAST)) || 0;

/** Whether any mode has progress worth a copy (the example progress is not). */
export const hasProgress = (s: SavedState) =>
  Object.values(s.profiles).some(
    (p) => p.source !== 'demo' && Object.keys(p.tasks).length + Object.keys(p.hideout).length + Object.keys(p.items).length > 0,
  );

export const reminderOn = () => local.get(REMIND) !== 'off';
export const setReminder = (on: boolean) => local.set(REMIND, on ? 'on' : 'off');
export const snoozeBackup = (now = Date.now()) => local.set(SNOOZE, String(now));

/**
 * Whether to remind the player to save a copy: there is progress, and neither a copy nor a reminder
 * in the last two weeks. The first time it sees progress it starts the clock instead, so a new player
 * is not asked on the first day.
 */
export function backupDue(s: SavedState, now = Date.now()): boolean {
  if (!reminderOn() || !hasProgress(s)) return false;
  const last = Math.max(lastBackup(), Number(local.get(SNOOZE)) || 0);
  if (!last) {
    snoozeBackup(now);
    return false;
  }
  return now - last > BACKUP_DAYS * DAY;
}

/**
 * Asks the browser to keep this site's data when space runs low or the site goes unused. Chrome and
 * Safari answer quietly; Firefox asks the player, so there it is only asked on the player's action.
 */
export async function keepStorage(): Promise<boolean> {
  try {
    const storage = navigator.storage;
    if (!storage?.persist) return false;
    if (await storage.persisted()) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}

/** Whether the browser asks for storage without a prompt. */
export const asksQuietly = () => typeof navigator !== 'undefined' && !/firefox/i.test(navigator.userAgent);

/** Whether the browser has promised to keep the data (`null` where it cannot tell). */
export async function storageKept(): Promise<boolean | null> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch {
    return null;
  }
}
