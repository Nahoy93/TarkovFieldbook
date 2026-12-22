/**
 * The player's position on the map, from the game's Screenshots folder (the Windows app, and Chrome
 * and Edge on a computer): the game names each screenshot after where the player stands (see
 * map/position.ts), so a screenshot taken in a raid shows them on the map. Only the files' names are
 * read, never the pictures. The folder is remembered, and so is following it: the next visit follows
 * it again by itself, or after one click when the browser wants its permission again (the Windows
 * app never asks). When the player ends raid mode, or the game says the raid is over, the position
 * leaves the map until the next screenshot.
 */
import { create } from 'zustand';
import { ask, inShell, onShell, type Listing } from '../desktop/bridge.ts';
import { pickShellFolder, shellFolder } from '../desktop/state.ts';
import { FRESH, newestShot, parseShot, shotOrder, type Shot } from '../map/position.ts';
import { canFollow, permission, pickFolder, saveFolder, savedFolder, setFollowing, wasFollowing, type LogsFolder } from './logsFolder.ts';
import { local } from './safe.ts';

/** How often the folder is looked at, in milliseconds (and whenever the page gets the focus back). */
const EVERY = 3000;
/** … in the Windows app, where the shell says when a screenshot comes: only in case that was missed. */
const EVERY_SHELL = 20_000;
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

/** Where the screenshots' names come from: a folder the browser may read, or the Windows app's shell. */
interface ShotSource {
  /** The folder's name, to show. */
  name: string;
  /** The names of the screenshots with a position. */
  names: () => Promise<string[]>;
  /** The browser's folder, to remember for the next visit. */
  handle?: LogsFolder;
}

function folderShots(folder: LogsFolder): ShotSource {
  return {
    name: folder.name,
    handle: folder,
    async names() {
      const names: string[] = [];
      for await (const h of folder.values()) if (h.kind === 'file' && parseShot(h.name)) names.push(h.name);
      return names;
    },
  };
}

/** The shell's Screenshots folder: its listing is sent again only when it changed. */
function shellShots(name: string): ShotSource {
  let stamp: string | undefined;
  let last: string[] = [];
  return {
    name,
    async names() {
      const listing = await ask<Listing>('list', { what: 'shots', ...(stamp && { stamp }) });
      if (!listing.same) last = listing.names.filter((n) => parseShot(n));
      stamp = listing.stamp;
      return last;
    },
  };
}

/** The Windows app's Screenshots folder: the one the shell knows, or one the player picks (always with `pick`). */
async function shellChoice(pick: boolean): Promise<ShotSource> {
  let folder = pick ? null : await shellFolder('shots');
  if (!folder?.path) folder = await pickShellFolder('shots');
  if (!folder?.path) throw new DOMException('No folder was chosen', 'AbortError');
  return shellShots(folder.name ?? 'Screenshots');
}

/**
 * Starts following the Screenshots folder: the one remembered from before (the browser may ask for
 * its permission again), or one the player picks, as always with `pick`. Throws when the player
 * closes the picker or refuses the permission (both "AbortError"), or the folder cannot be read.
 */
export async function followShots(pick = false): Promise<void> {
  if (inShell()) {
    await follow(await shellChoice(pick));
    return;
  }
  let folder = pick || refused ? null : await savedFolder('shots');
  if (folder && (await permission(folder, true)) !== 'granted') {
    refused = true;
    // Turned down: the map no longer offers to go on with it.
    setFollowing(false, 'shots');
    useShots.setState({ resume: null });
    throw new DOMException('The folder was not allowed', 'AbortError');
  }
  folder ??= await pickFolder({ id: 'tarkov-screenshots', startIn: 'documents' });
  await follow(folderShots(folder));
  refused = false;
}

/**
 * After a reload, follows the folder again if the player was following it: at once when the browser
 * still lets the app read it, else the map offers one click (`resume`).
 */
export async function resumeShots(): Promise<void> {
  if (!wasFollowing('shots') || !canFollow() || useShots.getState().on) return;
  if (inShell()) {
    try {
      await follow(await shellChoice(false));
    } catch {
      // No folder any more, or it cannot be read: the map's button starts it again.
      setFollowing(false, 'shots');
    }
    return;
  }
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
    await follow(folderShots(folder));
  } catch {
    // Moved or deleted: the map's button asks for the folder again.
    setFollowing(false, 'shots');
  }
}

/** Follows a folder the app may read: the screenshot of the raid going on now, then each new one. */
async function follow(root: ShotSource): Promise<void> {
  const names = await root.names();
  halt();
  if (root.handle) void saveFolder(root.handle, 'shots');
  setFollowing(true, 'shots');
  const seen = new Set(names);
  // The newest screenshot, unless it is older than a raid or from the raid the player ended; each new
  // one shows.
  const recent = newestShot(names);
  useShots.setState({ on: true, folder: root.name, found: names.length, shot: recent && Date.now() - recent.at.getTime() <= FRESH && !ended(recent) ? recent : null, resume: null });

  let alive = true;
  let busy = false;
  let again = false;
  const look = async () => {
    // Asked while it is looking: it looks once more after, so the screenshot that came meanwhile shows.
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      do {
        again = false;
        const now = await root.names();
        const fresh = now.filter((n) => !seen.has(n));
        for (const n of fresh) seen.add(n);
        const shot = newestShot(fresh);
        if (alive) useShots.setState(shot ? { found: now.length, shot } : { found: now.length });
      } while (again && alive);
    } catch {
      // The folder was moved or the permission taken back: it is looked at again next time.
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void look(), root.handle ? EVERY : EVERY_SHELL);
  // Back from the game: the screenshot just taken shows at once.
  const onFocus = () => void look();
  window.addEventListener('focus', onFocus);
  // The Windows app's shell says when a screenshot came, also while the game is in front.
  const off = root.handle ? null : onShell((e) => e.t === 'shots' && void look());
  stop = () => {
    alive = false;
    clearInterval(timer);
    window.removeEventListener('focus', onFocus);
    off?.();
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
