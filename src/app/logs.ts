/**
 * Reads the game's own log folder (Escape from Tarkov/Logs) in the browser: which account, character
 * and game mode each session was, and every quest the game reported as started, failed or finished.
 * Nothing leaves the computer. The formats follow TarkovMonitor (the-hideout/TarkovMonitor,
 * GameWatcher.cs): application logs name the session mode and then the profile (the character),
 * notification logs carry chat messages whose type 10/11/12 is a quest started/failed/finished and
 * whose templateId starts with the quest's id.
 *
 * The game writes neither the character's level nor its faction to the logs (TarkovMonitor says the
 * same of the level). What the quests give instead is in logHints.
 */
import type { LogsFolder } from './logsFolder.ts';
import { loadGameIds } from '../data/load.ts';
import type { Faction, GameMode, Task, Trader } from '../data/types.ts';

/**
 * The game's quest ids → the wiki's, loaded when logs are read: the data step's table
 * (public/data/game-ids.json, which tarkov.dev keeps up to date), or the one made once from tarkov.dev
 * when that file cannot be had.
 */
type TaskIds = Record<string, string>;
const taskIds = async (): Promise<TaskIds> =>
  (await loadGameIds()) ?? (await import('../state/legacy-ids.json').then((m) => (m.default as { tasks: TaskIds }).tasks));

export type LogStatus = 'started' | 'failed' | 'finished';

export interface LogEvent {
  at: string;
  mode: GameMode | 'unknown';
  bsgId: string;
  taskId?: string;
  status: LogStatus;
  messageId?: string;
  /** The character (game profile) that was chosen when the game logged it. */
  profile?: string;
}

/** A character chosen in the game: its profile id, account and game mode. */
export interface LogProfile {
  at: string;
  id: string;
  account: string;
  mode: GameMode | 'unknown';
}

export interface ModeScan {
  done: string[];
  failed: string[];
  active: string[];
  /** Every quest of the mode's character in the log, by the time of its last event. */
  seen: string[];
}

export interface LogScan {
  files: number;
  sessions: number;
  accounts: { id: string; mode: GameMode | 'unknown' }[];
  events: LogEvent[];
  /** The last status per quest of each mode's newest character. */
  byMode: Record<GameMode, ModeScan>;
  /** Quest events of an older character in the same mode (an earlier wipe): left out. */
  older: number;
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

/** The last entry at or before a time (entries in time order), else the first. */
const lastAt = <T extends { at: string }>(list: T[], at: string): T | undefined => {
  let found = list[0];
  for (const x of list) if (x.at <= at) found = x;
  return found;
};

/** Parses one session folder's files (application and notification logs). */
export function parseSession(
  files: { name: string; text: string }[],
  tasks: TaskIds,
): {
  modes: { at: string; mode: GameMode | 'unknown' }[];
  accounts: string[];
  profiles: { at: string; id: string; account: string }[];
  events: Omit<LogEvent, 'mode'>[];
} {
  const modes: { at: string; mode: GameMode | 'unknown' }[] = [];
  const profiles: { at: string; id: string; account: string }[] = [];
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
      if (prof) profiles.push({ at, id: prof[1], account: prof[2] });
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
  modes.sort((a, b) => a.at.localeCompare(b.at));
  profiles.sort((a, b) => a.at.localeCompare(b.at));
  // Each quest belongs to the character chosen before it (the application and notification logs are separate files).
  for (const e of events) e.profile = lastAt(profiles, e.at)?.id;
  return { modes, accounts: [...new Set(profiles.map((p) => p.account))], profiles, events };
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
  const profiles: LogProfile[] = [];
  const tasks = await taskIds();
  for (const group of folders.values()) {
    const texts = await Promise.all(group.map(async (f) => ({ name: f.name, text: await f.text() })));
    const s = parseSession(texts, tasks);
    const modeAt = (at: string) => lastAt(s.modes, at)?.mode ?? 'unknown';
    for (const p of s.profiles) profiles.push({ ...p, mode: modeAt(p.at) });
    for (const e of s.events) events.push({ ...e, mode: modeAt(e.at) });
  }
  return summarize(events, files.length, folders.size, profiles);
}

const modeOf = (mode: GameMode | 'unknown'): GameMode => (mode === 'unknown' ? 'pvp' : mode);

export function summarize(events: LogEvent[], files: number, sessions: number, profiles: LogProfile[]): LogScan {
  events.sort((a, b) => a.at.localeCompare(b.at));
  const chosen = [...profiles].sort((a, b) => a.at.localeCompare(b.at));
  // Each mode's newest character, and since when the log has it. Quests of an older one (an earlier
  // wipe, with its own profile id) are not this character's.
  const current = new Map<GameMode, { id: string; since: string }>();
  for (const p of chosen) {
    const mode = modeOf(p.mode);
    if (current.get(mode)?.id !== p.id) current.set(mode, { id: p.id, since: chosen.find((x) => x.id === p.id)!.at });
  }
  let older = 0;
  const kept = events.filter((e) => {
    const now = current.get(modeOf(e.mode));
    const ok = !now || (e.profile ? e.profile === now.id : e.at >= now.since);
    if (!ok) older++;
    return ok;
  });
  const last = new Map<string, LogEvent>();
  for (const e of kept) {
    const key = `${modeOf(e.mode)}:${e.bsgId}`;
    // A quest's place in "seen" is the time of its last event.
    last.delete(key);
    last.set(key, e);
  }
  const empty = (): ModeScan => ({ done: [], failed: [], active: [], seen: [] });
  const byMode: LogScan['byMode'] = { pvp: empty(), pve: empty(), seasonal: empty() };
  let unknown = 0;
  for (const [key, e] of last) {
    const mode = key.split(':')[0] as GameMode;
    if (!e.taskId) {
      unknown++;
      continue;
    }
    const bucket = e.status === 'finished' ? 'done' : e.status === 'failed' ? 'failed' : 'active';
    byMode[mode][bucket].push(e.taskId);
    byMode[mode].seen.push(e.taskId);
  }
  // The accounts, with the mode each was last chosen in.
  const accounts = new Map<string, GameMode | 'unknown'>();
  for (const p of chosen) {
    accounts.delete(p.account);
    accounts.set(p.account, p.mode);
  }
  return {
    files,
    sessions,
    accounts: [...accounts].map(([id, mode]) => ({ id, mode })),
    events: kept,
    byMode,
    older,
    unknown,
    first: kept[0]?.at,
    last: kept[kept.length - 1]?.at,
  };
}

/** What a character's quests in the log say about it, since the game logs neither its level nor its faction. */
export interface LogHints {
  /** A quest only one faction gets: the newest one in the log. */
  faction?: { side: Faction; taskId: string };
  /**
   * The highest level the character's quests need, directly or through a trader's loyalty level (a
   * loyalty level needs a player level): it is at least that level.
   */
  level?: { min: number; taskId: string; trader?: { id: string; level: number } };
  /** The loyalty levels the character's quests needed: it has at least these. */
  traders: Record<string, { level: number; taskId: string }>;
}

export function logHints(seen: string[], tasks: ReadonlyMap<string, Task>, traders: readonly Trader[] = []): LogHints {
  const hints: LogHints = { traders: {} };
  const playerLevel = (traderId: string, level: number) =>
    traders.find((t) => t.id === traderId)?.levels.find((l) => l.level === level)?.playerLevel ?? 0;
  // A quest's own level is the plainer reason, so it wins a tie with a loyalty level's.
  const raise = (min: number, taskId: string, trader?: { id: string; level: number }) => {
    const now = hints.level?.min ?? 1;
    if (min > now || (min === now && min > 1 && !trader)) hints.level = trader ? { min, taskId, trader } : { min, taskId };
  };
  for (const id of seen) {
    const task = tasks.get(id);
    if (!task) continue;
    if (task.faction !== 'any') hints.faction = { side: task.faction, taskId: id };
    raise(task.minLevel, id);
    for (const req of task.traderRequirements) {
      if (req.type !== 'level' || !['>=', '=', '=='].includes(req.compare) || req.value < 2) continue;
      if (req.value > (hints.traders[req.traderId]?.level ?? 1)) hints.traders[req.traderId] = { level: req.value, taskId: id };
      raise(playerLevel(req.traderId, req.value), id, { id: req.traderId, level: req.value });
    }
  }
  return hints;
}

/* ---------- Following the game live (Chrome and Edge on a computer) ---------- */

type Dir = LogsFolder;

export const canFollow = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/**
 * Asks for the Logs folder (or uses the one remembered from before), then reads the newest session's
 * notification log every few seconds and reports quest events that arrive after the start. Returns
 * the folder and a stop function.
 */
export async function followLogs(onEvent: (e: LogEvent) => void, folder?: Dir): Promise<{ root: Dir; stop: () => void }> {
  const pick = (window as unknown as { showDirectoryPicker: (o?: object) => Promise<Dir> }).showDirectoryPicker;
  const root = folder ?? (await pick({ id: 'tarkov-logs', mode: 'read' }));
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
  return {
    root,
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
}
