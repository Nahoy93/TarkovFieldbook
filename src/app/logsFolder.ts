/**
 * The game's Logs folder, remembered between visits: Chrome and Edge can keep a folder handle in
 * IndexedDB. Together with a flag for whether the player was following the game, the app can pick up
 * again after a reload, with one click when the browser wants its permission again.
 */
import { local } from './safe.ts';

const DB = 'tarkovfieldbook';
const STORE = 'handles';
const KEY = 'logs';
const FLAG = 'tarkovfieldbook.follow';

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

export async function saveFolder(folder: LogsFolder): Promise<void> {
  if (!hasDb()) return;
  try {
    await run('readwrite', (s) => s.put(folder, KEY));
  } catch {
    // A private window can refuse it: the folder is then asked for again next time.
  }
}

export async function savedFolder(): Promise<LogsFolder | null> {
  if (!hasDb()) return null;
  try {
    return ((await run('readonly', (s) => s.get(KEY))) as LogsFolder | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Whether the player was following the game when the page last closed. */
export const wasFollowing = () => local.get(FLAG) === 'on';
export const setFollowing = (on: boolean) => local.set(FLAG, on ? 'on' : 'off');

/** Whether the browser still lets the app read the folder ('prompt': it asks on the next click). */
export async function permission(folder: LogsFolder, ask: boolean): Promise<Permission> {
  try {
    if (ask && folder.requestPermission) return await folder.requestPermission({ mode: 'read' });
    return folder.queryPermission ? await folder.queryPermission({ mode: 'read' }) : 'granted';
  } catch {
    return 'denied';
  }
}
