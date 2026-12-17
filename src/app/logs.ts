/**
 * Reads the game's own log folder (Escape from Tarkov/Logs): which account, character and game mode
 * each session was, every quest the game reported as started, failed or finished, and, while the
 * game is followed, the steps of a raid and what the flea market and the insurance say. Nothing
 * leaves the computer. The formats follow TarkovMonitor (the-hideout/TarkovMonitor, GameWatcher.cs):
 * application logs name the session mode, then the profile (the character), and the steps of a raid;
 * notification logs carry messages whose type 10/11/12 is a quest started/failed/finished and whose
 * templateId starts with the quest's id.
 *
 * The game writes neither the character's level nor its faction to the logs (TarkovMonitor says the
 * same of the level). What the quests give instead is in logHints.
 */
import { loadGameIds } from '../data/load.ts';
import type { Faction, GameMode, Task, Trader } from '../data/types.ts';
import { newestSession, type LogSource } from './logSource.ts';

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

/** A step of a raid, as the game logs it. */
export type RaidStep =
  /** A map starts loading. */
  | 'loading'
  /** The map is loaded and the game looks for a match: the queue. */
  | 'matching'
  /** A match is found: the raid's map and number are known. */
  | 'found'
  /** The countdown before a raid begins. */
  | 'countdown'
  /** The raid begins. */
  | 'started'
  /** The raid is ending: the game's own log says so before the server does. */
  | 'stopping'
  /** The raid is over, says the server. */
  | 'over'
  /** The player left the queue. */
  | 'aborted'
  /** The game is back in its menus. */
  | 'menu';

/** What one entry of a log says, of the things the app follows. */
export type LogLine =
  | { type: 'mode'; at: string; mode: GameMode | 'unknown' }
  | { type: 'profile'; at: string; id: string; account: string }
  | { type: 'quest'; at: string; bsgId: string; taskId?: string; status: LogStatus; messageId?: string }
  | {
      type: 'raid';
      at: string;
      step: RaidStep;
      /** The map's file as it loads ("maps/woods_preset.bundle"). */
      scene?: string;
      /** The map by the game's own name ("bigmap", "Woods"). */
      location?: string;
      /** A raid on the game's servers (false: one run on the player's computer, in PvE). */
      online?: boolean;
      raidId?: string;
    }
  | {
      type: 'flea';
      at: string;
      /** Sold; false: the offer ran out unsold. */
      sold: boolean;
      messageId?: string;
      buyer?: string;
      /** How many were sold. */
      count?: number;
      /** What came for them: the game's item ids (money, mostly) and how many of each. */
      got?: { tpl: string; count: number }[];
    }
  | { type: 'insurance'; at: string; messageId?: string };

const SCENE = /scene preset path:(maps\/[a-zA-Z0-9_]+\.bundle)/;
const LOCATION = /Location: ([^,|]+)/;
const RAID_ID = /shortId: ([A-Z0-9]{6})/;
/** The line of the game's output log that says a raid is ending. */
export const GAME_STOPPING = 'EFT.NetworkGame`1:GameStopping()';
/** The flea market's two messages, by the game's template ids: sold, and an offer that ran out. */
const FLEA_SOLD = '5bdabfb886f7743e152e867e 0';
const FLEA_EXPIRED = '5bdabfe486f7743e1665df6e 0';
/** A message's JSON is never longer than this many lines: one that does not end is let go. */
const LONGEST_MESSAGE = 4000;

/** What an application log line says of a raid, if anything. */
function raidStep(msg: string): Omit<Extract<LogLine, { type: 'raid' }>, 'type' | 'at'> | null {
  if (!msg.includes('application|')) return null;
  if (msg.includes('application|scene preset path:')) return { step: 'loading', scene: SCENE.exec(msg)?.[1] };
  if (msg.includes('application|LocationLoaded')) return { step: 'matching' };
  if (msg.includes('application|TRACE-NetworkGameCreate profileStatus'))
    return { step: 'found', location: LOCATION.exec(msg)?.[1].trim(), online: msg.includes('RaidMode: Online'), raidId: RAID_ID.exec(msg)?.[1] };
  if (msg.includes('application|GameStarting')) return { step: 'countdown' };
  if (msg.includes('application|GameStarted')) return { step: 'started' };
  if (msg.includes('application|Network game matching aborted') || msg.includes('application|Network game matching cancelled')) return { step: 'aborted' };
  if (msg.includes('application|Init: pstrGameVersion: ')) return { step: 'menu' };
  return null;
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value.slice(0, 64) : undefined);
const count = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined);

/** What a notification's JSON says: a quest, the flea market, the insurance, or the end of a raid. */
function message(at: string, note: string, body: string, tasks: TaskIds): LogLine | null {
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(body) as Record<string, unknown>;
  } catch {
    // A message cut off at the end of a file: skipped.
    return null;
  }
  if (note === 'UserMatchOver') return { type: 'raid', at, step: 'over', location: text(json.location), raidId: text(json.shortId) };
  const m = (typeof json.message === 'object' && json.message !== null ? json.message : {}) as Record<string, unknown>;
  const template = typeof m.templateId === 'string' ? m.templateId : '';
  const messageId = text(m._id);
  if (m.type === 10 || m.type === 11 || m.type === 12) {
    if (!template) return null;
    const bsgId = template.split(' ')[0];
    return { type: 'quest', at, bsgId, taskId: tasks[bsgId], status: m.type === 10 ? 'started' : m.type === 11 ? 'failed' : 'finished', messageId };
  }
  if (m.type === 4 && (template === FLEA_SOLD || template === FLEA_EXPIRED)) {
    const data = (typeof m.systemData === 'object' && m.systemData !== null ? m.systemData : {}) as Record<string, unknown>;
    const items = (typeof m.items === 'object' && m.items !== null ? (m.items as Record<string, unknown>).data : null) as unknown;
    const got: { tpl: string; count: number }[] = [];
    for (const item of Array.isArray(items) ? items.slice(0, 20) : []) {
      const tpl = text((item as Record<string, unknown> | null)?._tpl);
      const upd = (item as { upd?: Record<string, unknown> } | null)?.upd;
      if (tpl) got.push({ tpl, count: count(upd?.StackObjectsCount) ?? 1 });
    }
    return { type: 'flea', at, sold: template === FLEA_SOLD, messageId, buyer: text(data.buyerNickname), count: count(data.itemCount), ...(got.length ? { got } : {}) };
  }
  if (m.type === 8) return { type: 'insurance', at, messageId };
  return null;
}

/**
 * Reads logs as their text comes, a piece at a time: `feed` takes more whole lines of one file and
 * gives what they say, in order. A message's JSON follows its line on the next lines, from a line "{"
 * to a line "}", and may come with a later piece.
 */
export function logParser(tasks: TaskIds) {
  const waiting = new Map<string, { at: string; note: string; body: string[] | null }>();
  return {
    feed(file: string, piece: string): LogLine[] {
      const out: LogLine[] = [];
      for (const line of piece.split(/\r?\n/)) {
        const h = HEAD.exec(line);
        if (!h) {
          const w = waiting.get(file);
          if (!w) continue;
          if (!w.body) {
            if (line.startsWith('{')) w.body = [line];
            continue;
          }
          w.body.push(line);
          if (line.startsWith('}')) {
            waiting.delete(file);
            const said = message(w.at, w.note, w.body.join('\n'), tasks);
            if (said) out.push(said);
          } else if (w.body.length > LONGEST_MESSAGE) waiting.delete(file);
          continue;
        }
        waiting.delete(file);
        const at = `${h[1]} ${h[2]}`;
        const msg = h[3];
        const mode = MODE.exec(msg);
        if (mode) out.push({ type: 'mode', at, mode: sessionMode(mode[1]) });
        const prof = PROFILE.exec(msg);
        if (prof) out.push({ type: 'profile', at, id: prof[1], account: prof[2] });
        const step = raidStep(msg);
        if (step) out.push({ type: 'raid', at, ...step });
        if (msg.includes('ChatMessageReceived')) waiting.set(file, { at, note: 'ChatMessageReceived', body: null });
        else if (msg.includes('Got notification | UserMatchOver')) waiting.set(file, { at, note: 'UserMatchOver', body: null });
      }
      return out;
    },
  };
}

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
  const parser = logParser(tasks);
  files.forEach((f, i) => {
    for (const line of parser.feed(String(i), f.text)) {
      if (line.type === 'mode') modes.push({ at: line.at, mode: line.mode });
      else if (line.type === 'profile') profiles.push({ at: line.at, id: line.id, account: line.account });
      else if (line.type === 'quest') events.push({ at: line.at, bsgId: line.bsgId, taskId: line.taskId, status: line.status, messageId: line.messageId });
    }
  });
  modes.sort((a, b) => a.at.localeCompare(b.at));
  profiles.sort((a, b) => a.at.localeCompare(b.at));
  // Each quest belongs to the character chosen before it (the application and notification logs are separate files).
  for (const e of events) e.profile = lastAt(profiles, e.at)?.id;
  return { modes, accounts: [...new Set(profiles.map((p) => p.account))], profiles, events };
}

/** The logs the app reads, by their names: the application and the notification logs. */
const READ = /(application|notifications).*\.log$/i;

/** One session's quests and characters, added to a scan's. */
function addSession(texts: { name: string; text: string }[], tasks: TaskIds, events: LogEvent[], profiles: LogProfile[]) {
  const s = parseSession(texts, tasks);
  const modeAt = (at: string) => lastAt(s.modes, at)?.mode ?? 'unknown';
  for (const p of s.profiles) profiles.push({ ...p, mode: modeAt(p.at) });
  for (const e of s.events) events.push({ ...e, mode: modeAt(e.at) });
}

/** Reads a chosen Logs folder (or some of its files): every session, in time order. */
export async function scanLogs(list: FileList | File[]): Promise<LogScan> {
  const files = [...list].filter((f) => READ.test(f.name));
  const folders = new Map<string, File[]>();
  for (const f of files) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : 'loose';
    folders.set(folder, [...(folders.get(folder) ?? []), f]);
  }
  const events: LogEvent[] = [];
  const profiles: LogProfile[] = [];
  const tasks = await taskIds();
  for (const group of folders.values()) addSession(await Promise.all(group.map(async (f) => ({ name: f.name, text: await f.text() }))), tasks, events, profiles);
  return summarize(events, files.length, folders.size, profiles);
}

/** A whole log, read a piece at a time. */
async function readAll(source: LogSource, session: string, file: string): Promise<string> {
  let out = '';
  let from = 0;
  for (;;) {
    const piece = await source.read(session, file, from);
    out += piece.text;
    if (!piece.more || piece.next <= from) return out;
    from = piece.next;
  }
}

/**
 * Reads every session of the Logs folder the Windows app found (or any source of logs), like
 * scanLogs; `progress` hears how far it has come. A session that cannot be read is left out.
 */
export async function scanSource(source: LogSource, progress?: (done: number, total: number) => void): Promise<LogScan> {
  const tasks = await taskIds();
  const sessions = await source.sessions();
  const events: LogEvent[] = [];
  const profiles: LogProfile[] = [];
  let files = 0;
  let read = 0;
  for (const [i, session] of sessions.entries()) {
    try {
      const names = (await source.files(session)).map((f) => f.name).filter((name) => READ.test(name));
      const texts: { name: string; text: string }[] = [];
      for (const name of names) texts.push({ name, text: await readAll(source, session, name) });
      addSession(texts, tasks, events, profiles);
      files += texts.length;
      if (texts.length) read++;
    } catch {
      // Removed while it was read, or not readable: the other sessions still count.
    }
    progress?.(i + 1, sessions.length);
  }
  return summarize(events, files, read, profiles);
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

/* ---------- Following the game live (Chrome and Edge on a computer, and the Windows app) ---------- */

export { canFollow } from './logsFolder.ts';

/** What the follower tells: what a log says, or that the game started a new session. */
export type Followed = LogLine | { type: 'session'; at: string; name: string };

export interface LogContext {
  /** New since the following began; false for what the log held already, which is only learned. */
  live: boolean;
  /** The session's game mode and character when the entry was read. */
  mode: GameMode | 'unknown';
  profile?: string;
}

/** A moment as the game's logs write it, in the computer's own time: "2026-12-17 18:03:22.123". */
export function logTime(date: Date): string {
  const p = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}.${p(date.getMilliseconds(), 3)}`;
}

/** The order the logs of a session are read in: the application log names the mode and the character the others' entries belong to. */
const logOrder = (name: string): number => (/application/i.test(name) ? 0 : /notifications/i.test(name) ? 1 : 2);
/** The game's own output log: read only for the sign that a raid is ending. */
const OUTPUT = /output.*\.log$/i;

/**
 * Follows the newest session of a Logs folder: reads what its logs hold, then what is added to them,
 * and tells `onLine` each thing they say (a quest, a step of a raid, a sale). The first read only
 * learns what is there already (`live` is false). A session the game starts later is followed from
 * its top. The folder is looked at every `every` milliseconds, and whenever `look` is called. Throws
 * when the folder cannot be read at the start.
 */
export async function followLogs(source: LogSource, onLine: (line: Followed, context: LogContext) => void, every = 4000): Promise<{ stop: () => void; look: () => void }> {
  const tasks = await taskIds();
  let session: string | undefined;
  let parser = logParser(tasks);
  const offsets = new Map<string, number>();
  const seen = new Set<string>();
  let mode: GameMode | 'unknown' = 'unknown';
  let profile: string | undefined;
  let first = true;
  let stopped = false;

  const tell = (line: Followed) => {
    if (line.type === 'mode') mode = line.mode;
    else if (line.type === 'profile') profile = line.id;
    else if (line.type === 'quest' || line.type === 'flea' || line.type === 'insurance') {
      // A message is told once, also when its log is read again from the top.
      const key = line.messageId ?? `${line.at}:${line.type}:${line.type === 'quest' ? `${line.bsgId}:${line.status}` : ''}`;
      if (seen.has(key)) return;
      seen.add(key);
    }
    onLine(line, { live: !first, mode, profile });
  };

  const once = async () => {
    const newest = newestSession(await source.sessions());
    if (!newest) return;
    if (newest !== session) {
      // The game started again: its new session is followed from the top.
      session = newest;
      parser = logParser(tasks);
      offsets.clear();
      mode = 'unknown';
      profile = undefined;
      tell({ type: 'session', at: logTime(new Date()), name: newest });
    }
    const files = (await source.files(session)).filter((f) => READ.test(f.name) || OUTPUT.test(f.name));
    files.sort((a, b) => logOrder(a.name) - logOrder(b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const file of files) {
      const output = !READ.test(file.name);
      // The output log is long and only its new lines matter: what it held before is not read.
      let from = offsets.get(file.name) ?? (output && first ? file.size : 0);
      if (file.size < from) from = 0;
      while (file.size > from && !stopped) {
        const piece = await source.read(session, file.name, from);
        if (output) {
          if (piece.text.includes(GAME_STOPPING)) tell({ type: 'raid', at: logTime(new Date()), step: 'stopping' });
        } else for (const line of parser.feed(file.name, piece.text)) tell(line);
        if (piece.next <= from) break;
        from = piece.next;
        if (!piece.more) break;
      }
      offsets.set(file.name, from);
    }
  };

  let busy = false;
  let again = false;
  const look = () => {
    if (stopped) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    void (async () => {
      try {
        do {
          again = false;
          await once();
        } while (again && !stopped);
      } catch {
        // The folder was moved, or the game holds a file for a moment: it is looked at again next time.
      } finally {
        busy = false;
      }
    })();
  };

  await once();
  // From here on, what the logs say is new, also in a folder that had no session yet.
  first = false;
  const timer = setInterval(look, every);
  return {
    look,
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
}
