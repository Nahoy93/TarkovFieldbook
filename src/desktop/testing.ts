/**
 * For the tests: the Windows app's shell in memory, with the real one's answers (desktop/src-tauri/
 * src/bridge.rs): the game's two folders as plain text and names, what the site asked for, and a way
 * to say what the shell would say (a folder changed, a key was pressed).
 */
import type { Hello, KeyName, KeysReport, Listing, Piece, ShellEvent, ShellFolder, UpdateReport } from './bridge.ts';

export interface FakeGame {
  /** The Logs folder: each session's files with their text. Null: the shell found no such folder. */
  logs: Record<string, Record<string, string>> | null;
  /** The screenshots' names. Null: the shell knows no Screenshots folder. */
  shots: string[] | null;
  /** The keys another program has. */
  busy: KeyName[];
  /** What the folder picker answers, by kind (none: the picker is closed). */
  picks: { logs?: Record<string, Record<string, string>>; shots?: string[] };
  /** Today, for what counts as an old screenshot (the real shell asks the computer's clock). */
  today: Date;
  /** The screenshots moved to the recycle bin. */
  bin: string[];
  /** What the shell knows of a newer version of the program (a program built without a key: `on` false). */
  update: UpdateReport;
  /** The newer version GitHub would name if it were asked now (undefined: it does not answer). */
  out: string | null | undefined;
  /** An install does not take: the shell says it failed. */
  installFails: boolean;
  /** The versions installed. */
  installed: string[];
}

/** A key of the player's own that types nothing: the only kind the real shell takes from other programs. */
const OWN = /^(F([1-9]|1\d|2[0-4])|Numpad\d|Numpad(Add|Subtract|Multiply|Divide|Decimal)|Insert|Home|End|PageUp|PageDown|Pause|ScrollLock)$/;

const stamp = (parts: string[]) => `${parts.length}-${parts.join('\u0001')}`;
const bytes = (text: string) => new TextEncoder().encode(text);

/** Puts a shell on the page. `remove` takes it away again. */
export function fakeShell(start: Partial<FakeGame> = {}) {
  const game: FakeGame = {
    logs: {},
    shots: [],
    busy: [],
    picks: {},
    today: new Date(),
    bin: [],
    update: { on: false, version: null, quiet: null, tried: 0 },
    out: null,
    installFails: false,
    installed: [],
    ...start,
  };
  const asked: { command: string; args: Record<string, unknown> }[] = [];
  const notices: { title: string; body?: string }[] = [];
  let chosen = { logs: false, shots: false };
  let keys: KeysReport = { on: false, got: [], busy: [], refused: [] };
  let watching = { logs: false, shots: false };

  const folder = (kind: 'logs' | 'shots'): ShellFolder => {
    const there = game[kind] !== null;
    const name = kind === 'logs' ? 'Logs' : 'Screenshots';
    return {
      path: there ? (kind === 'logs' ? `C:\\Battlestate Games\\Escape from Tarkov\\${name}` : `C:\\Users\\Player\\Documents\\Escape from Tarkov\\${name}`) : null,
      name: there ? name : null,
      chosen: chosen[kind],
      there,
      sessions: kind === 'logs' && game.logs ? Object.keys(game.logs).length : null,
    };
  };

  const answer = (command: string, args: Record<string, unknown>): unknown => {
    switch (command) {
      case 'hello':
        return { api: 1, version: '0.1.0', os: 'windows', logs: folder('logs'), shots: folder('shots'), keys, update: { ...game.update } } satisfies Hello;
      case 'find': {
        const kind = args.kind as 'logs' | 'shots';
        if (args.forget) chosen = { ...chosen, [kind]: false };
        return folder(kind);
      }
      case 'pick': {
        const kind = args.kind as 'logs' | 'shots';
        const picked = game.picks[kind];
        if (!picked) return null;
        if (kind === 'logs') game.logs = picked as Record<string, Record<string, string>>;
        else game.shots = picked as string[];
        chosen = { ...chosen, [kind]: true };
        return folder(kind);
      }
      case 'list': {
        const listing = (names: string[], files: { name: string; size: number }[] = []): Listing => {
          const now = stamp(files.length ? files.map((f) => `${f.name}:${f.size}`) : names);
          return args.stamp === now ? { stamp: now, same: true, names: [], files: [] } : { stamp: now, same: false, names, files };
        };
        if (args.what === 'shots') {
          if (!game.shots) throw 'no-folder';
          return listing([...game.shots].sort());
        }
        if (!game.logs) throw 'no-folder';
        if (args.what === 'sessions') return listing(Object.keys(game.logs));
        const session = game.logs[String(args.session)];
        if (!session) throw 'not-found';
        return listing(
          [],
          Object.entries(session).map(([name, text]) => ({ name, size: bytes(text).length })),
        );
      }
      case 'read': {
        const text = game.logs?.[String(args.session)]?.[String(args.file)];
        if (text === undefined) throw game.logs ? 'not-found' : 'no-folder';
        const all = bytes(text);
        const reset = Number(args.from) > all.length;
        const from = reset ? 0 : Number(args.from);
        const cut = all.lastIndexOf(10) + 1;
        const end = Math.max(from, cut);
        const decode = (part: Uint8Array) => new TextDecoder().decode(part);
        return { lines: decode(all.subarray(from, end)), rest: decode(all.subarray(end)), next: end, size: all.length, more: false, reset } satisfies Piece;
      }
      case 'watch':
        watching = { logs: args.logs === true, shots: args.shots === true };
        return null;
      case 'keys': {
        const want = args.want as { on: boolean; morse?: string; send?: string };
        const report: KeysReport = { on: want.on, got: [], busy: [], refused: [] };
        const take = (name: KeyName) => (game.busy.includes(name) ? report.busy : report.got).push(name);
        if (want.on) {
          (['dot', 'dash', 'send'] as const).forEach(take);
          if (want.morse) (OWN.test(want.morse) ? take : (n: KeyName) => report.refused.push(n))('morse');
          if (want.send) (OWN.test(want.send) && want.send !== want.morse ? take : (n: KeyName) => report.refused.push(n))('own-send');
        }
        keys = report;
        return report;
      }
      case 'tidy': {
        const days = Number(args.days);
        if (!Number.isInteger(days) || days < 1 || days > 365) throw 'bad-days';
        if (!game.shots) throw 'no-folder';
        // By the day in the name, as the real shell does (it also asks the file's own age).
        const day = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
        const old = game.shots.filter((name) => {
          const m = /^(\d{4})-(\d{2})-(\d{2})\[/.exec(name);
          return !!m && day(game.today) - day(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) > days;
        });
        if (args.dry === true) return { found: old.length, moved: 0 };
        game.shots = game.shots.filter((name) => !old.includes(name));
        game.bin.push(...old);
        return { found: old.length, moved: old.length };
      }
      case 'update': {
        if (!game.update.on) throw 'off';
        // As the real shell: it remembers what GitHub said, and counts the installs it began of a version.
        const asked = () => {
          if (game.out === undefined) throw 'failed';
          if (game.out !== game.update.version) game.update = { ...game.update, version: game.out, tried: 0 };
        };
        if (args.act === 'check') asked();
        else if (args.act === 'install') {
          asked();
          const version = game.update.version;
          if (!version) throw 'no-update';
          game.update = { ...game.update, tried: game.update.tried + 1 };
          if (game.installFails) throw 'failed';
          // The real program ends here, and the new one starts: it has nothing newer to tell of.
          game.installed.push(version);
          game.out = null;
          game.update = { ...game.update, version: null, tried: 0 };
        } else if (args.act !== 'look') throw 'failed';
        return { ...game.update };
      }
      case 'notify': {
        const title = String(args.title ?? '').trim();
        if (!title) throw 'bad-name';
        notices.push({ title, ...(typeof args.body === 'string' && { body: args.body }) });
        return null;
      }
      default:
        throw 'failed';
    }
  };

  const shell = {
    invoke: async (command: string, args: Record<string, unknown> = {}) => {
      asked.push({ command, args });
      return answer(command, args);
    },
  };
  Object.defineProperty(window, '__tfbShell', { value: shell, configurable: true });

  return {
    game,
    /** Every question the site asked, in order. */
    asked,
    /** The questions with one command. */
    calls: (command: string) => asked.filter((a) => a.command === command).map((a) => a.args),
    notices,
    /** Which folders the shell watches now. */
    watching: () => watching,
    /** The keys the shell holds now. */
    keys: () => keys,
    /** The shell says something happened. */
    tell: (event: ShellEvent) => window.dispatchEvent(new CustomEvent('tfb-shell', { detail: event })),
    remove: () => {
      delete (window as { __tfbShell?: unknown }).__tfbShell;
    },
  };
}
