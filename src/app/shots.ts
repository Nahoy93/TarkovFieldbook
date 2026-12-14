/**
 * The player's position on the map, from the game's Screenshots folder (Chrome and Edge on a
 * computer): the game names each screenshot after where the player stands (see map/position.ts), so
 * a screenshot taken in a raid shows them on the map. Only the files' names are read, never the
 * pictures, and nothing leaves the computer. The folder is remembered, so following it again takes
 * one click.
 */
import { create } from 'zustand';
import { newestShot, parseShot, type Shot } from '../map/position.ts';
import { permission, pickFolder, saveFolder, savedFolder, type LogsFolder } from './logsFolder.ts';

/** How often the folder is looked at, in milliseconds (and whenever the page gets the focus back). */
const EVERY = 3000;
/** A screenshot from before the start is shown when it is at most this old (the raid going on now). */
const FRESH = 30 * 60_000;

export interface Shots {
  /** Whether the folder is followed now. */
  on: boolean;
  /** The folder's name. */
  folder: string;
  /** How many screenshots the folder has (none: perhaps the wrong folder). */
  found: number;
  /** The newest screenshot: taken since the start, or shortly before it. */
  shot: Shot | null;
}

const OFF: Shots = { on: false, folder: '', found: 0, shot: null };
export const useShots = create<Shots>(() => OFF);

let stop: (() => void) | null = null;
/** The browser was not allowed to read the remembered folder: the next start asks for a folder. */
let refused = false;

/** The screenshots' names in the folder. */
async function shotNames(folder: LogsFolder): Promise<string[]> {
  const names: string[] = [];
  for await (const h of folder.values()) if (h.kind === 'file' && parseShot(h.name)) names.push(h.name);
  return names;
}

/**
 * Starts following the Screenshots folder: the one remembered from before (the browser may ask for
 * its permission again), or one the player picks, as always with `pick`. Throws when the player
 * closes the picker or refuses the permission (both "AbortError"), or the folder cannot be read.
 */
export async function followShots(pick = false): Promise<void> {
  let folder = pick || refused ? null : await savedFolder('shots');
  if (folder && (await permission(folder, true)) !== 'granted') {
    refused = true;
    throw new DOMException('The folder was not allowed', 'AbortError');
  }
  folder ??= await pickFolder({ id: 'tarkov-screenshots', startIn: 'documents' });
  const root = folder;
  const names = await shotNames(root);
  refused = false;
  stopShots();
  void saveFolder(root, 'shots');
  const seen = new Set(names);
  const recent = newestShot(names);
  useShots.setState({ on: true, folder: root.name, found: names.length, shot: recent && Date.now() - recent.at.getTime() <= FRESH ? recent : null });

  let alive = true;
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = await shotNames(root);
      const fresh = now.filter((n) => !seen.has(n));
      for (const n of fresh) seen.add(n);
      const shot = newestShot(fresh);
      if (alive) useShots.setState(shot ? { found: now.length, shot } : { found: now.length });
    } catch {
      // The folder was moved or the permission taken back: it is looked at again next time.
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void look(), EVERY);
  // Back from the game: the screenshot just taken shows at once.
  const onFocus = () => void look();
  window.addEventListener('focus', onFocus);
  stop = () => {
    alive = false;
    clearInterval(timer);
    window.removeEventListener('focus', onFocus);
  };
}

export function stopShots(): void {
  stop?.();
  stop = null;
  useShots.setState(OFF);
}
