/**
 * Reads the game's own log folder (Escape from Tarkov/Logs) in the browser: which account and game
 * mode each session was, and every quest the game reported as started, failed or finished. Nothing
 * leaves the computer. The formats follow TarkovMonitor (the-hideout/TarkovMonitor, GameWatcher.cs):
 * application logs name the profile and session mode, notification logs carry chat messages whose
 * type 10/11/12 is a quest started/failed/finished and whose templateId starts with the quest's id.
 */
import type { GameMode } from '../data/types.ts';

/** The game's quest ids are tarkov.dev's old ids: the table that gives the wiki's is loaded when logs are read. */
type TaskIds = Record<string, string>;
const taskIds = (): Promise<TaskIds> => import('../state/legacy-ids.json').then((m) => (m.default as { tasks: TaskIds }).tasks);

export type LogStatus = 'started' | 'failed' | 'finished';

export interface LogEvent {
  at: string;
  mode: GameMode | 'unknown';
  bsgId: string;
  taskId?: string;
  status: LogStatus;
  messageId?: string;
}

export interface LogScan {
  files: number;
  sessions: number;
  accounts: { id: string; mode: GameMode | 'unknown' }[];
  events: LogEvent[];
  /** The last status per quest and mode. */
  byMode: Record<GameMode, { done: string[]; failed: string[]; active: string[] }>;
  unknown: number;
  first?: string;
  last?: string;
}

const HEAD = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}\.\d{3})(?: [+-]\d{2}:\d{2})?\|(.*)$/;
const PROFILE = /(?:Select(?:ed)?Profile|PrepareSelectedProfileLocally|CompleteSelectedProfile) ProfileId:(\w+) AccountId:(\d+)/;
const MODE = /Session mode: ([^\s|]+)/;

export function sessionMode(raw: string): GameMode | 'unknown' {
  const s = raw.toLowerCase();
  if (s === 'pve') return 'pve';
  if (s === 'regular' || s === 'pvp') return 'pvp';
  if (s === 'pvpseason' || s === 'seasonal' || s === 'szn') return 'seasonal';
  return 'unknown';
}

/** Parses one session folder's files (application and notification logs). */
export function parseSession(
  files: { name: string; text: string }[],
  tasks: TaskIds,
): { modes: { at: string; mode: GameMode | 'unknown' }[]; accounts: string[]; events: Omit<LogEvent, 'mode'>[] } {
  const modes: { at: string; mode: GameMode | 'unknown' }[] = [];
  const accounts = new Set<string>();
  const events: Omit<LogEvent, 'mode'>[] = [];
  for (const f of files) {
    const lines = f.text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const h = HEAD.exec(lines[i]);
      if (!h) continue;
      const at = `${h[1]} ${h[2]}`;
      const msg = h[3];
      const mode = MODE.exec(msg);
      if (mode) modes.push({ at, mode: sessionMode(mode[1]) });
      const prof = PROFILE.exec(msg);
      if (prof) accounts.add(prof[2]);
      if (!msg.includes('ChatMessageReceived')) continue;
      // The message's JSON follows on the next lines: from a line "{" to a line "}".
      let j = i + 1;
      while (j < lines.length && !lines[j].startsWith('{') && !HEAD.test(lines[j])) j++;
      if (j >= lines.length || !lines[j].startsWith('{')) continue;
      let k = j;
      while (k < lines.length && !lines[k].startsWith('}')) k++;
      const body = lines.slice(j, k + 1).join('\n');
      i = k;
      try {
        const json = JSON.parse(body) as { message?: { _id?: string; type?: number; templateId?: string } };
        const t = json.message?.type;
        const template = json.message?.templateId;
        if (!template || (t !== 10 && t !== 11 && t !== 12)) continue;
        const bsgId = template.split(' ')[0];
        events.push({ at, bsgId, taskId: tasks[bsgId], status: t === 10 ? 'started' : t === 11 ? 'failed' : 'finished', messageId: json.message?._id });
      } catch {
        // A message cut off at the end of a file: skipped.
      }
    }
  }
  return { modes, accounts: [...accounts], events };
}

/** Reads a chosen Logs folder (or some of its files): every session, in time order. */
export async function scanLogs(list: FileList | File[]): Promise<LogScan> {
  const files = [...list].filter((f) => /\.log$/i.test(f.name) && /(application|notifications)/i.test(f.name));
  const folders = new Map<string, File[]>();
  for (const f of files) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : 'loose';
    folders.set(folder, [...(folders.get(folder) ?? []), f]);
  }
  const events: LogEvent[] = [];
  const accounts = new Map<string, GameMode | 'unknown'>();
  const tasks = await taskIds();
  for (const group of folders.values()) {
    const texts = await Promise.all(group.map(async (f) => ({ name: f.name, text: await f.text() })));
    const s = parseSession(texts, tasks);
    const modes = s.modes.sort((a, b) => a.at.localeCompare(b.at));
    const modeAt = (at: string) => {
      let mode: GameMode | 'unknown' = modes[0]?.mode ?? 'unknown';
      for (const m of modes) if (m.at <= at) mode = m.mode;
      return mode;
    };
    for (const a of s.accounts) accounts.set(a, modes[modes.length - 1]?.mode ?? 'unknown');
    for (const e of s.events) events.push({ ...e, mode: modeAt(e.at) });
  }
  return summarize(events, files.length, folders.size, [...accounts].map(([id, mode]) => ({ id, mode })));
}

export function summarize(events: LogEvent[], files: number, sessions: number, accounts: LogScan['accounts']): LogScan {
  events.sort((a, b) => a.at.localeCompare(b.at));
  const last = new Map<string, LogEvent>();
  for (const e of events) last.set(`${e.mode === 'unknown' ? 'pvp' : e.mode}:${e.bsgId}`, e);
  const byMode: LogScan['byMode'] = {
    pvp: { done: [], failed: [], active: [] },
    pve: { done: [], failed: [], active: [] },
    seasonal: { done: [], failed: [], active: [] },
  };
  let unknown = 0;
  for (const [key, e] of last) {
    const mode = key.split(':')[0] as GameMode;
    if (!e.taskId) {
      unknown++;
      continue;
    }
    const bucket = e.status === 'finished' ? 'done' : e.status === 'failed' ? 'failed' : 'active';
    byMode[mode][bucket].push(e.taskId);
  }
  return { files, sessions, accounts, events, byMode, unknown, first: events[0]?.at, last: events[events.length - 1]?.at };
}

/* ---------- Following the game live (Chrome and Edge on a computer) ---------- */

type Dir = FileSystemDirectoryHandle & { values: () => AsyncIterable<FileSystemHandle> };

export const canFollow = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/**
 * Asks for the Logs folder, then reads the newest session's notification log every few seconds and
 * reports quest events that arrive after the start. Returns a stop function.
 */
export async function followLogs(onEvent: (e: LogEvent) => void): Promise<() => void> {
  const pick = (window as unknown as { showDirectoryPicker: (o?: object) => Promise<Dir> }).showDirectoryPicker;
  const root = await pick({ id: 'tarkov-logs', mode: 'read' });
  const tasks = await taskIds();
  const seen = new Set<string>();
  // The first read only learns what is already in the log; later reads report what is new.
  let first = true;
  let stopped = false;
  const tick = async () => {
    let newest: Dir | null = null;
    for await (const h of root.values()) if (h.kind === 'directory' && h.name.startsWith('log_') && (!newest || h.name > newest.name)) newest = h as Dir;
    if (!newest) return;
    const files: { name: string; text: string }[] = [];
    for await (const h of newest.values()) {
      if (h.kind === 'file' && /(application|notifications).*\.log$/i.test(h.name)) files.push({ name: h.name, text: await (await (h as FileSystemFileHandle).getFile()).text() });
    }
    const s = parseSession(files, tasks);
    const mode = s.modes[s.modes.length - 1]?.mode ?? 'unknown';
    for (const e of s.events) {
      const key = e.messageId ?? `${e.at}:${e.bsgId}:${e.status}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!first) onEvent({ ...e, mode });
    }
    first = false;
  };
  await tick();
  const timer = setInterval(() => !stopped && tick().catch(() => undefined), 4000);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
