/**
 * The raid the game is in, as its log tells it while the game is followed: a map loads, the queue,
 * a match, the countdown, the raid, and its end. The log names the map in the game's own words
 * ("bigmap" is Customs), which are put into the app's maps here. Only the Windows app uses it
 * (desktop/game.ts): it shows the state at the top, opens the raid's map and takes the player's
 * position off the map when the raid is over.
 */
import { create } from 'zustand';
import type { GameMode } from '../data/types.ts';
import type { Followed } from './logs.ts';

export type RaidPhase =
  /** In the menus, or the game is not running. */
  | 'idle'
  /** A map loads. */
  | 'loading'
  /** The map is loaded and the game looks for a match. */
  | 'matching'
  /** A match is found; the raid loads. */
  | 'found'
  /** The countdown before the raid. */
  | 'countdown'
  /** In the raid. */
  | 'raid';

export interface Raid {
  phase: RaidPhase;
  /** When the phase began, in milliseconds: a raid's clock counts from it. */
  since: number;
  /** The game's own name for the map ("bigmap"), once it has said it. */
  location: string | null;
  /** The map's file while it loads ("maps/woods_preset.bundle"): it hints at the map before the game names it. */
  scene: string | null;
  /** The game mode of the session the raid is in. */
  mode: GameMode | 'unknown';
  /** The raid's short number, which the game shows in a corner of the screen. */
  raidId: string | null;
}

export const NO_RAID: Raid = { phase: 'idle', since: 0, location: null, scene: null, mode: 'unknown', raidId: null };

/** A raid lasts under an hour: one that seems to go on longer than this has ended without a word (the game crashed). */
export const RAID_LONGEST = 90 * 60_000;
/** … and so has a queue or a load that seems to. */
export const QUEUE_LONGEST = 30 * 60_000;

/** A time as the logs write it ("2026-12-17 18:03:22.123", the computer's own time), in milliseconds. */
export function logMillis(at: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/.exec(at);
  if (!m) return Date.now();
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  return new Date(y, mo - 1, d, h, mi, s, Number((m[7] ?? '0').padEnd(3, '0'))).getTime();
}

/** The raid after one more thing the log said. `starts` remembers when each raid began, for a player who comes back into it. */
export function raidAfter(raid: Raid, line: Followed, mode: GameMode | 'unknown', starts?: Map<string, number>): Raid {
  // The game was started again: whatever went on in the last session is over.
  if (line.type === 'session') return NO_RAID;
  if (line.type !== 'raid') return raid;
  const at = logMillis(line.at);
  switch (line.step) {
    case 'loading':
      return { phase: 'loading', since: at, location: null, scene: line.scene ?? null, mode, raidId: null };
    case 'matching':
      return { ...raid, phase: 'matching', since: at, mode };
    case 'found':
      return { ...raid, phase: 'found', since: at, location: line.location ?? raid.location, mode, raidId: line.raidId ?? null };
    case 'countdown':
      return { ...raid, phase: 'countdown', since: at, mode };
    case 'started': {
      // Back in a raid left before (the game was restarted): its clock goes on from its first start.
      const began = raid.raidId ? starts?.get(raid.raidId) : undefined;
      if (raid.raidId && began === undefined) starts?.set(raid.raidId, at);
      return { ...raid, phase: 'raid', since: began ?? at, mode };
    }
    case 'over':
      // The server's word that a raid is over is in another log than the raid's steps, so it may be
      // read after the next raid has begun to load: it ends only the raid it is about.
      if (at < raid.since || (line.raidId && raid.raidId && line.raidId !== raid.raidId)) return raid;
      return NO_RAID;
    case 'stopping':
    case 'aborted':
    case 'menu':
      return NO_RAID;
  }
}

/** The raid, unless it has gone on longer than a raid (or a queue) can: then it ended without the log saying so. */
export function freshRaid(raid: Raid, now: number): Raid {
  if (raid.phase === 'idle') return raid;
  return now - raid.since > (raid.phase === 'raid' ? RAID_LONGEST : QUEUE_LONGEST) ? NO_RAID : raid;
}

/** The game's names for its maps (the log's "Location:"), in small letters, with the app's maps. */
const LOCATIONS: Record<string, string> = {
  bigmap: 'customs',
  factory4_day: 'factory',
  factory4_night: 'factory',
  interchange: 'interchange',
  laboratory: 'the-lab',
  labyrinth: 'the-labyrinth',
  lighthouse: 'lighthouse',
  rezervbase: 'reserve',
  sandbox: 'ground-zero',
  sandbox_high: 'ground-zero',
  shoreline: 'shoreline',
  tarkovstreets: 'streets-of-tarkov',
  terminal: 'terminal',
  woods: 'woods',
};

/** Words in the name of a map's file as it loads, with the app's maps (the first that is in the name counts). */
const SCENES: [string, string][] = [
  ['sandbox', 'ground-zero'],
  ['factory', 'factory'],
  ['customs', 'customs'],
  ['woods', 'woods'],
  ['shoreline', 'shoreline'],
  ['shopping_mall', 'interchange'],
  ['rezerv', 'reserve'],
  ['laboratory', 'the-lab'],
  ['labyrinth', 'the-labyrinth'],
  ['lighthouse', 'lighthouse'],
  ['city', 'streets-of-tarkov'],
  ['terminal', 'terminal'],
];

export interface RaidMap {
  /** The app's map of the raid, when it is known and the app has it. */
  mapId: string | null;
  /** The game's name for a map the app does not know and the player has not named yet: the app asks which it is. */
  ask: string | null;
}

/**
 * The app's map of a raid. `has` says whether the app has a map; `taught` holds the maps the player
 * named for places the app did not know (desktop/prefs.ts). While the map loads, before the game
 * has named it, the map's file gives a first guess.
 */
export function raidMap(raid: Raid, has: (mapId: string) => boolean, taught: Record<string, string> = {}): RaidMap {
  if (raid.phase === 'idle') return { mapId: null, ask: null };
  if (raid.location) {
    const name = raid.location.toLowerCase();
    if (name in taught) return { mapId: taught[name] && has(taught[name]) ? taught[name] : null, ask: null };
    const known = LOCATIONS[name];
    if (known) return { mapId: has(known) ? known : null, ask: null };
    return { mapId: null, ask: raid.location };
  }
  const scene = raid.scene?.toLowerCase() ?? '';
  const guess = SCENES.find(([word]) => scene.includes(word))?.[1];
  return { mapId: guess && has(guess) ? guess : null, ask: null };
}

/** The raid right now (the Windows app, while it follows the game). */
export const useRaid = create<Raid>(() => NO_RAID);

const starts = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let lapsed: (() => void) | null = null;

/** Sets what is done when a raid ends without the log saying so: it went on too long to be true. */
export function whenRaidLapses(then: (() => void) | null) {
  lapsed = then;
}

/** Looks now and then whether the raid has gone on too long to be true. */
function watch(on: boolean) {
  if (on && !timer) {
    timer = setInterval(() => {
      const raid = useRaid.getState();
      const fresh = freshRaid(raid, Date.now());
      if (fresh === raid) return;
      setRaid(fresh);
      lapsed?.();
    }, 30_000);
  } else if (!on && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function setRaid(raid: Raid) {
  useRaid.setState(raid, true);
  watch(raid.phase !== 'idle');
}

/**
 * Takes one more thing the log said; gives the raid before and after it, and whether the line is
 * about a raid the player was in before (`again`: the game was restarted in the middle of it).
 */
export function tellRaid(line: Followed, mode: GameMode | 'unknown'): { before: Raid; after: Raid; again: boolean } {
  const before = useRaid.getState();
  const again = line.type === 'raid' && !!line.raidId && starts.has(line.raidId);
  const after = freshRaid(raidAfter(before, line, mode, starts), Date.now());
  if (starts.size > 20) starts.delete(starts.keys().next().value!);
  if (after !== before) setRaid(after);
  return { before, after, again };
}

/** No raid: the game is no longer followed. */
export function resetRaid() {
  starts.clear();
  setRaid(NO_RAID);
}
