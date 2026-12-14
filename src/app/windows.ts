/**
 * Keeps the app's windows in step. An app installed on a computer and a tab of the same browser keep
 * the progress and the sync settings in the same place, as two tabs do, and each would write its own
 * over what the other saved. When another window saves, this one reads it: a quest ticked or a friend
 * added in the browser shows in the app at once, and the other way round. (An app installed on an
 * iPhone or iPad keeps its own, apart from Safari's: there a link is pasted in the app.)
 */
import { STORAGE_KEY, useStore } from '../state/store.ts';
import { SYNC_KEY, useSync } from '../sync/state.ts';

let reading = false;

/** Whether the change being made was read from another window, which sends it to the sync server itself. */
export const fromOtherWindow = () => reading;

/** Reads what another window saved, as it saves it. Returns how to stop (for the tests). */
export function followOtherWindows(): () => void {
  const saved = (event: StorageEvent) => {
    if (event.storageArea !== localStorage) return;
    const store = event.key === STORAGE_KEY ? useStore : event.key === SYNC_KEY ? useSync : null;
    if (!store) return;
    // localStorage answers at once, so the store takes the saved state before this returns.
    reading = true;
    try {
      void store.persist.rehydrate();
    } finally {
      reading = false;
    }
  };
  addEventListener('storage', saved);
  return () => removeEventListener('storage', saved);
}
