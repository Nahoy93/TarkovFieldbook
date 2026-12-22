/**
 * The Windows app's shell (desktop/): the small program around the site when it runs as an app on a
 * computer. The shell puts a handle on the page before any of the site's code runs
 * (desktop/src-tauri/src/page.js); a browser has none. Through it the site asks for the game's two
 * folders, reads the logs and the screenshots' names, takes the Morse keys, shows Windows
 * notifications, and says when the program should update itself. The shell answers nothing else,
 * and only to this site.
 *
 * Everything the game's files say is still worked out here in the site, the same code a browser
 * runs: the shell only reads, lists and listens.
 */

interface Handle {
  invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
}

const handle = (): Handle | null => {
  const found = typeof window === 'undefined' ? undefined : (window as Window & { __tfbShell?: Handle }).__tfbShell;
  return found && typeof found.invoke === 'function' ? found : null;
};

/** Whether the site runs in the Windows app. */
export const inShell = (): boolean => handle() !== null;

/**
 * The shell could not do what it was asked. Its `code` is the shell's short word for why:
 * 'no-folder' (no folder of that kind is known), 'not-found', 'io' (the folder or file could not be
 * read), 'bad-name', 'bad-days' (a number of days it does not take), 'too-many' (notifications),
 * 'off' (this program does not update itself), 'no-update' (nothing newer is out), 'busy' (an
 * install is going on), or 'failed' for anything else.
 */
export class ShellError extends Error {
  code: string;
  constructor(code: string) {
    super(`The Windows app could not do it: ${code}`);
    this.name = 'ShellError';
    this.code = code;
  }
}

/** Asks the shell for one of the things it does (desktop/src-tauri/src/bridge.rs). */
export async function ask<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const shell = handle();
  if (!shell) throw new ShellError('no-shell');
  try {
    return (await shell.invoke(command, args)) as T;
  } catch (e) {
    throw new ShellError(typeof e === 'string' && /^[a-z-]{1,24}$/.test(e) ? e : 'failed');
  }
}

/** One of the game's two folders, as the shell knows it. */
export interface ShellFolder {
  /** Where it is, to show the player. None: not found, and none chosen. */
  path: string | null;
  name: string | null;
  /** The player chose it; else the shell found it. */
  chosen: boolean;
  /** It is there now (the game makes its Screenshots folder with the first screenshot). */
  there: boolean;
  /** How many sessions a Logs folder holds. */
  sessions: number | null;
}

/** The Morse keys by name: the fixed three, and the player's own Morse key and send key. */
export type KeyName = 'dot' | 'dash' | 'send' | 'morse' | 'own-send';

export interface KeysReport {
  on: boolean;
  /** The keys that work in the game now. */
  got: KeyName[];
  /** Another program has the key: Windows gives a key to one program only. */
  busy: KeyName[];
  /** A key of the player's own that types (a letter, say): it is not taken from other programs. */
  refused: KeyName[];
}

/** What the shell knows of a newer version of the program (desktop/src-tauri/src/update.rs). */
export interface UpdateReport {
  /** The program can update itself: it was built with the key its updates are signed with. */
  on: boolean;
  /** A newer version that is out, as far as the shell knows. */
  version: string | null;
  /** How many seconds ago the game last wrote to its logs. Null: no Logs folder is known, or it holds no session. */
  quiet: number | null;
  /** How many times an install of that version was begun. */
  tried: number;
}

/** A version as the shell names one ("0.2.0", "1.0.0-beta.1"). */
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(-[0-9A-Za-z.-]{1,40})?$/;

/** What the shell said of updates, with only what the site can use. */
export function updateReport(value: unknown): UpdateReport {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return {
    on: v.on === true,
    version: typeof v.version === 'string' && VERSION.test(v.version) ? v.version : null,
    quiet: typeof v.quiet === 'number' && Number.isFinite(v.quiet) && v.quiet >= 0 ? v.quiet : null,
    tried: typeof v.tried === 'number' && Number.isInteger(v.tried) && v.tried > 0 ? v.tried : 0,
  };
}

export interface Hello {
  /** The bridge's version: the site uses only what that version has. */
  api: number;
  /** The program's version ("0.1.0"). */
  version: string;
  os: string;
  logs: ShellFolder;
  shots: ShellFolder;
  keys: KeysReport;
  update: UpdateReport;
}

/** A listing of the shell's: sessions or screenshots by name, or a session's log files. */
export interface Listing {
  /** Sent back with the next question, the answer is just `same` while nothing changed. */
  stamp: string;
  same: boolean;
  names: string[];
  files: { name: string; size: number }[];
}

/** A piece of a log: whole lines from an offset, and where the next piece starts. */
export interface Piece {
  lines: string;
  rest: string;
  next: number;
  size: number;
  more: boolean;
  reset: boolean;
}

/** What the shell tells the site as it happens. */
export type ShellEvent =
  | { t: 'logs' }
  | { t: 'shots' }
  /** A Morse key, heard whatever program has the focus; `at` is in the shell's milliseconds. */
  | { t: 'key'; id: 'dot' | 'dash' | 'send' | 'morse'; down: boolean; at: number }
  /** A newer version of the program is out, and the shell had not heard of it before. */
  | { t: 'update'; version: string };

const KEY_IDS = ['dot', 'dash', 'send', 'morse'];

function shellEvent(detail: unknown): ShellEvent | null {
  if (typeof detail !== 'object' || detail === null) return null;
  const d = detail as Record<string, unknown>;
  if (d.t === 'logs' || d.t === 'shots') return { t: d.t };
  if (d.t === 'key' && typeof d.id === 'string' && KEY_IDS.includes(d.id) && typeof d.down === 'boolean' && typeof d.at === 'number' && Number.isFinite(d.at))
    return { t: 'key', id: d.id as 'dot', down: d.down, at: d.at };
  if (d.t === 'update' && typeof d.version === 'string' && VERSION.test(d.version)) return { t: 'update', version: d.version };
  return null;
}

/** Listens to the shell: a folder changed, a Morse key was pressed, or a newer version is out. Returns how to stop. */
export function onShell(listener: (event: ShellEvent) => void): () => void {
  const on = (e: Event) => {
    const event = shellEvent((e as CustomEvent).detail);
    if (event) listener(event);
  };
  window.addEventListener('tfb-shell', on);
  return () => window.removeEventListener('tfb-shell', on);
}

let offset: number | null = null;

/**
 * A time of the shell's, on the page's own clock (`performance.now()`). The two clocks differ by a
 * fixed amount, taken from the first key heard, so the time between two keys is exactly the shell's:
 * how late a key reaches a page behind the game does not make a dot a dash.
 */
export function pageTime(at: number, now = performance.now()): number {
  offset ??= now - at;
  return at + offset;
}

/** For tests: the clocks unknown to each other again. */
export function resetPageTime() {
  offset = null;
}
