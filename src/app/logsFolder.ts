/**
 * The game's Logs folder (and its Screenshots folder), remembered between visits: Chrome and Edge can
 * keep a folder handle in IndexedDB. Together with a flag for whether the player was following it,
 * the app can pick up again after a reload, with one click when the browser wants its permission
 * again. The Windows app keeps no handle: its shell knows the folders (desktop/state.ts), so only the
 * flags are used there, and nothing is asked again.
 */
import { inShell } from '../desktop/bridge.ts';
import { local } from './safe.ts';

const DB = 'tarkovfieldbook';
const STORE = 'handles';
/** The folders kept: the game's Logs folder, and its Screenshots folder (the player's position on the map). */
type FolderKey = 'logs' | 'shots';
/** Whether the player was following each folder (the logs' flag kept its first name). */
const FLAGS: Record<FolderKey, string> = { logs: 'tarkovfieldbook.follow', shots: 'tarkovfieldbook.followShots' };

type Permission = 'granted' | 'denied' | 'prompt';
export type LogsFolder = FileSystemDirectoryHandle & {
  values: () => AsyncIterable<FileSystemHandle>;
  queryPermission?: (o: { mode: 'read' }) => Promise<Permission>;
  requestPermission?: (o: { mode: 'read' }) => Promise<Permission>;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

const hasDb = () => typeof indexedDB !== 'undefined';

export async function saveFolder(folder: LogsFolder, key: FolderKey = 'logs'): Promise<void> {
  if (!hasDb()) return;
  try {
    await run('readwrite', (s) => s.put(folder, key));
  } catch {
    // A private window can refuse it: the folder is then asked for again next time.
  }
}

export async function savedFolder(key: FolderKey = 'logs'): Promise<LogsFolder | null> {
  if (!hasDb()) return null;
  try {
    return ((await run('readonly', (s) => s.get(key))) as LogsFolder | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Whether the app can read a folder on the computer: the Windows app, and Chrome and Edge on a computer. */
export const canFollow = () => inShell() || (typeof window !== 'undefined' && 'showDirectoryPicker' in window);

/** Asks the player for a folder (the browser's own folder picker); `id` makes it start where it was last. */
export const pickFolder = (o: { id: string; startIn?: 'documents' }): Promise<LogsFolder> =>
  (window as unknown as { showDirectoryPicker: (o: object) => Promise<LogsFolder> }).showDirectoryPicker({ ...o, mode: 'read' });

/** Whether the player was following the game (or the screenshots) when the page last closed. */
export const wasFollowing = (key: FolderKey = 'logs') => local.get(FLAGS[key]) === 'on';
export const setFollowing = (on: boolean, key: FolderKey = 'logs') => local.set(FLAGS[key], on ? 'on' : 'off');

/** Whether the browser still lets the app read the folder ('prompt': it asks on the next click). */
export async function permission(folder: LogsFolder, ask: boolean): Promise<Permission> {
  try {
    if (ask && folder.requestPermission) return await folder.requestPermission({ mode: 'read' });
    return folder.queryPermission ? await folder.queryPermission({ mode: 'read' }) : 'granted';
  } catch {
    return 'denied';
  }
}
