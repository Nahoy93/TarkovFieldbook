/**
 * A pretend game on disk for the tests: a Logs folder with sessions as the game names them, and a
 * Screenshots folder. The lines follow the game's own format (date, time, zone | version | level |
 * log | message), so the tests read what the app will read from the real game.
 */
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const VERSION = '1.0.0.5.42334';

const two = (n) => String(n).padStart(2, '0');

/** A session folder's name: the hour has no leading zero, as the game writes it. */
export const sessionName = (d) => `log_${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}_${d.getHours()}-${two(d.getMinutes())}-${two(d.getSeconds())}_${VERSION}`;

/** A log line's start: `2026-12-17 18:03:25.123 +01:00|1.0.0.5.42334|Info|application|`. */
export function head(d, log, level = 'Info') {
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${ms} +01:00|${VERSION}|${level}|${log}|`;
}

/** A screenshot's name: the time, where the player stands, where they look, and a running number. */
export function shotName(d, [x, y, z], n = 0) {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}[${two(d.getHours())}-${two(d.getMinutes())}]_${x}, ${y}, ${z}_0.0, 0.70711, 0.0, 0.70711_12.34 (${n}).png`;
}

export class Game {
  constructor() {
    // The temporary folder by its full name: Windows may hand it out by a short one (RUNNER~1).
    this.root = mkdtempSync(join(realpathSync.native(tmpdir()), 'tfb-game-'));
    this.logs = join(this.root, 'Escape from Tarkov', 'Logs');
    this.shots = join(this.root, 'Documents', 'Escape From Tarkov', 'Screenshots');
    this.data = join(this.root, 'appdata');
    mkdirSync(this.logs, { recursive: true });
    mkdirSync(this.shots, { recursive: true });
    mkdirSync(this.data, { recursive: true });
  }

  /** Starts a session at a time; returns its folder name. */
  session(at) {
    const name = sessionName(at);
    mkdirSync(join(this.logs, name), { recursive: true });
    return name;
  }

  /** A session's log file path: `application` or `notifications`. */
  file(session, log) {
    return join(this.logs, session, `${session.slice(4)} ${log}_000.log`);
  }

  /** Adds text to a session's log, as the game appends lines. */
  write(session, log, text) {
    appendFileSync(this.file(session, log), text);
  }

  /** Adds one line to a session's application log. */
  app(session, at, message) {
    this.write(session, 'application', `${head(at, 'application')}${message}\r\n`);
  }

  /** Adds a notification with its JSON on the lines after it, as the game writes them. */
  notify(session, at, kind, json) {
    this.write(session, 'notifications', `${head(at, 'push-notifications')}Got notification | ${kind}\r\n${JSON.stringify(json, null, 2).replace(/\n/g, '\r\n')}\r\n`);
  }

  /**
   * A trader's message that a quest was started, failed or finished, as the game logs it: the
   * message's type says which, and its template starts with the quest's own id.
   */
  quest(session, at, id, status) {
    const type = { started: 10, failed: 11, finished: 12 }[status];
    const text = { started: 'description', failed: 'failMessageText', finished: 'successMessageText' }[status];
    const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    this.notify(session, at, 'ChatMessageReceived', {
      type: 'new_message',
      eventId: hex(24),
      dialogId: '54cb50c76803fa8b248b4571',
      message: {
        _id: hex(24),
        uid: '54cb50c76803fa8b248b4571',
        type,
        dt: Math.floor(at.getTime() / 1000),
        text: 'quest started',
        templateId: `${id} ${text}`,
        hasRewards: status === 'finished',
        rewardCollected: false,
        items: {},
        maxStorageTime: 172800,
      },
    });
  }

  /**
   * A step of a raid, as the game logs it: a map `loads` (its file's name), the map is loaded and
   * the game is `queued`, a match is `found` (the game's name for the map, the raid's number, and
   * whether it is on the game's servers), the `countdown`, the raid has `started`, and the server
   * says it is `over`.
   */
  raid(session, at, step, { scene, location, raidId = 'ABC123', online = true } = {}) {
    if (step === 'loads') this.app(session, at, `scene preset path:maps/${scene}.bundle rcid:${scene}.scenespreset.asset`);
    else if (step === 'queued') this.app(session, at, 'LocationLoaded:12.34 real:13.21 diff:0.87');
    else if (step === 'found') {
      this.app(session, at, 'MatchingCompleted:25.10 real:25.92 diff:0.82');
      this.app(
        session,
        at,
        `TRACE-NetworkGameCreate profileStatus: 'Profileid: 5f0a1b2c3d4e5f6a7b8c9d0e, Status: Busy, RaidMode: ${online ? 'Online' : 'Local'}, Ip: 10.0.0.1, Port: 17000, Location: ${location}, Sid: 10.0.0.1-17000_PLAYER_17.12.26_18-30-00, GameMode: deathmatch, shortId: ${raidId}'`,
      );
    } else if (step === 'countdown') this.app(session, at, 'GameStarting:8.21 real:8.30 diff:0.09');
    else if (step === 'started') this.app(session, at, 'GameStarted:10.42 real:10.61 diff:0.19');
    else if (step === 'over') this.notify(session, at, 'UserMatchOver', { type: 'userMatchOver', eventId: 'e'.repeat(24), location, shortId: raidId });
    else throw new Error(`no such step of a raid: ${step}`);
  }

  /**
   * Takes a screenshot (an empty file: only its name is ever read), written at the time in its
   * name, as the game's are. Returns its name.
   */
  shot(at, position, n = 0) {
    const name = shotName(at, position, n);
    writeFileSync(join(this.shots, name), '');
    utimesSync(join(this.shots, name), at, at);
    return name;
  }

  remove() {
    try {
      // On Windows a file may be held a moment longer by the web view that just closed.
      rmSync(this.root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    } catch {
      // Left for the system to clear with its other temporary files: no test depends on it.
    }
  }
}
