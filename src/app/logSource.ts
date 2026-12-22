/**
 * Where the game's logs are read from: a folder the browser may read (Chrome and Edge on a computer),
 * or the Windows app's shell. Either way a log is read from where the last read stopped, in whole
 * lines, so a long session is not read from its top every few seconds.
 */
import { ask, type Listing, type Piece } from '../desktop/bridge.ts';
import type { LogsFolder } from './logsFolder.ts';

export interface LogFile {
  name: string;
  /** How long the file is now, in bytes. */
  size: number;
}

export interface LogPiece {
  /** Whole lines, from the offset asked for. */
  text: string;
  /** Where the next piece starts. */
  next: number;
  /** More whole lines wait after this piece. */
  more: boolean;
}

export interface LogSource {
  /** The folder's name, to show. */
  name: string;
  /** The session folders (`log_…`), in any order. */
  sessions(): Promise<string[]>;
  /** One session's log files. */
  files(session: string): Promise<LogFile[]>;
  /** Text of one log from a byte offset. */
  read(session: string, file: string, from: number): Promise<LogPiece>;
}

const SESSION = /^log_(\d{1,4})\.(\d{1,4})\.(\d{1,4})_(\d{1,4})-(\d{1,4})-(\d{1,4})(?:_.*)?$/i;

/**
 * When a session started, read from its folder's name (`log_2026.12.17_9-05-22_1.0.0.5.42334`). The
 * game writes the hour without a leading zero, so the names do not sort by themselves: 9 o'clock
 * would come after 18.
 */
export function sessionTime(name: string): number[] | null {
  const m = SESSION.exec(name);
  return m ? m.slice(1, 7).map(Number) : null;
}

/** The order of two sessions: by their start, and by name where a name has no time in it. */
export function sessionOrder(a: string, b: string): number {
  const ta = sessionTime(a);
  const tb = sessionTime(b);
  if (!ta || !tb) return ta ? 1 : tb ? -1 : a < b ? -1 : a > b ? 1 : 0;
  for (let i = 0; i < 6; i++) if (ta[i] !== tb[i]) return ta[i] - tb[i];
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The session that started last. */
export function newestSession(names: readonly string[]): string | undefined {
  let newest: string | undefined;
  for (const name of names) if (newest === undefined || sessionOrder(name, newest) > 0) newest = name;
  return newest;
}

/** The most the browser reads of a file in one go, in bytes. */
const MAX_READ = 4 << 20;

/** A folder the browser may read, as a source of logs. */
export function folderSource(root: LogsFolder): LogSource {
  const sessions = new Map<string, LogsFolder>();
  const files = new Map<string, FileSystemFileHandle>();
  return {
    name: root.name,
    async sessions() {
      sessions.clear();
      for await (const h of root.values()) if (h.kind === 'directory' && /^log_/i.test(h.name)) sessions.set(h.name, h as LogsFolder);
      return [...sessions.keys()];
    },
    async files(session) {
      const dir = sessions.get(session);
      if (!dir) return [];
      const out: LogFile[] = [];
      for await (const h of dir.values()) {
        if (h.kind !== 'file' || !/\.log$/i.test(h.name)) continue;
        files.set(`${session}/${h.name}`, h as FileSystemFileHandle);
        out.push({ name: h.name, size: (await (h as FileSystemFileHandle).getFile()).size });
      }
      return out;
    },
    async read(session, file, from) {
      const handle = files.get(`${session}/${file}`);
      if (!handle) throw new Error(`No such log: ${file}`);
      const whole = await handle.getFile();
      // Shorter than where the last read stopped: the file was replaced, and is read from its top.
      const start = from > whole.size ? 0 : from;
      const bytes = new Uint8Array(await whole.slice(start, start + MAX_READ).arrayBuffer());
      const end = start + bytes.length;
      const full = bytes.length === MAX_READ && end < whole.size;
      // Up to the last line end: a line the game has not finished is read again next time, whole.
      const lineEnd = bytes.lastIndexOf(10);
      const cut = lineEnd >= 0 ? lineEnd + 1 : full ? bytes.length : 0;
      return { text: new TextDecoder().decode(bytes.subarray(0, cut)), next: start + cut, more: full };
    },
  };
}

/** The Windows app's shell as a source of logs: the game's Logs folder, found by the shell or chosen by the player. */
export function shellSource(name: string): LogSource {
  return {
    name,
    sessions: async () => (await ask<Listing>('list', { what: 'sessions' })).names,
    files: async (session) => (await ask<Listing>('list', { what: 'logs', session })).files,
    async read(session, file, from) {
      const piece = await ask<Piece>('read', { session, file, from });
      return { text: piece.lines, next: piece.next, more: piece.more };
    },
  };
}
