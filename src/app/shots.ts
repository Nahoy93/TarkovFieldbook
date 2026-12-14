/**
 * The player's position on the map, from the game's Screenshots folder (Chrome and Edge on a
 * computer): the game names each screenshot after where the player stands (see map/position.ts), so
 * a screenshot taken in a raid shows them on the map. Only the files' names are read, never the
 * pictures. The folder is remembered, and so is following it: the next visit follows it again by
 * itself, or after one click when the browser wants its permission again. When the player ends raid
 * mode, the raid is over: the position leaves the map until the next screenshot.
 */
import { create } from 'zustand';
import { FRESH, newestShot, parseShot, shotOrder, type Shot } from '../map/position.ts';
import { canFollow, permission, pickFolder, saveFolder, savedFolder, setFollowing, wasFollowing, type LogsFolder } from './logsFolder.ts';
import { local } from './safe.ts';

/** How often the folder is looked at, in milliseconds (and whenever the page gets the focus back). */
const EVERY = 3000;
/** The screenshot taken off the map when the player ended raid mode (its name). */
const CLEARED = 'tarkovfieldbook.shotCleared';

export interface Shots {
  /** Whether the folder is followed now. */
  on: boolean;
  /** The folder's name. */
  folder: string;
  /** How many screenshots the folder has (none: perhaps the wrong folder). */
  found: number;
  /** The newest screenshot: taken since the start, or shortly before it; none after the player ended raid mode, until the next. */
  shot: Shot | null;
  /**
   * The remembered folder's name when the player followed it before the page reloaded and the
   * browser wants a click before the app reads it again.
   */
  resume: string | null;
}

const OFF: Shots = { on: false, folder: '', found: 0, shot: null, resume: null };
export const useShots = create<Shots>(() => OFF);

let stop: (() => void) | null = null;
/** The browser was not allowed to read the remembered folder: the next start asks for a folder. */
let refused = false;

/** Whether a screenshot is from a raid the player ended: the one taken off the map, or an older one. */
function ended(shot: Shot): boolean {
  const name = local.get(CLEARED);
  const gone = name ? parseShot(name) : null;
  return !!gone && shotOrder(shot) <= shotOrder(gone);
}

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
    // Turned down: the map no longer offers to go on with it.
    setFollowing(false, 'shots');
    useShots.setState({ resume: null });
    throw new DOMException('The folder was not allowed', 'AbortError');
  }
  folder ??= await pickFolder({ id: 'tarkov-screenshots', startIn: 'documents' });
  await follow(folder);
  refused = false;
}

/**
 * After a reload, follows the folder again if the player was following it: at once when the browser
 * still lets the app read it, else the map offers one click (`resume`).
 */
export async function resumeShots(): Promise<void> {
  if (!wasFollowing('shots') || !canFollow() || useShots.getState().on) return;
  const folder = await savedFolder('shots');
  if (!folder) {
    setFollowing(false, 'shots');
    return;
  }
  if ((await permission(folder, false)) !== 'granted') {
    useShots.setState({ resume: folder.name });
    return;
  }
  try {
    await follow(folder);
  } catch {
    // Moved or deleted: the map's button asks for the folder again.
    setFollowing(false, 'shots');
  }
}

/** Follows a folder the app may read: the screenshot of the raid going on now, then each new one. */
async function follow(root: LogsFolder): Promise<void> {
  const names = await shotNames(root);
  halt();
  void saveFolder(root, 'shots');
  setFollowing(true, 'shots');
  const seen = new Set(names);
  // The newest screenshot, unless it is older than a raid or from the raid the player ended; each new
  // one shows.
  const recent = newestShot(names);
  useShots.setState({ on: true, folder: root.name, found: names.length, shot: recent && Date.now() - recent.at.getTime() <= FRESH && !ended(recent) ? recent : null, resume: null });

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

function halt() {
  stop?.();
  stop = null;
}

/**
 * The player ended raid mode: the raid is over, so their position leaves the map (and friends no
 * longer see it) until the next screenshot. The folder is still followed, and the screenshot does not
 * come back after a reload either.
 */
export function clearShot(): void {
  const { shot } = useShots.getState();
  if (!shot) return;
  local.set(CLEARED, shot.name);
  useShots.setState({ shot: null });
}

/** The player stops following the folder (the next visit does not follow it either). */
export function stopShots(): void {
  halt();
  setFollowing(false, 'shots');
  useShots.setState(OFF);
}
