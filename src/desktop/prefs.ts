/**
 * The Windows app's own choices, kept on this computer only (they are about this computer's game,
 * so they are not part of the progress that syncs): whether the map and the game mode follow the
 * raid that loads, which of the game's events get a Windows notification, how old a screenshot
 * with a position may get before it is moved to the recycle bin, and whether a new version of the
 * program is installed without a question.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** What the game's log tells that a notification can say. */
export const GAME_EVENTS = ['match', 'raid', 'quest', 'flea', 'insurance'] as const;
export type GameEvent = (typeof GAME_EVENTS)[number];

/** The longest a screenshot with a position can be kept before it is tidied away, in days. */
export const TIDY_LONGEST = 365;

export interface DesktopPrefs {
  /** The map page and the game mode follow the raid the game loads. */
  followRaid: boolean;
  /** A Windows notification for each kind of event. */
  notify: Record<GameEvent, boolean>;
  /** Screenshots with a position older than this many days go to the recycle bin; 0: none ever does. */
  tidyDays: number;
  /** A new version of the program found as the app starts is installed by itself, when the game does not seem to be running. */
  autoUpdate: boolean;
  /**
   * Maps the player named for a place the app did not know: the game's name for it, in small
   * letters, with the app's map ('': none of the app's maps, do not ask again).
   */
  maps: Record<string, string>;
}

export const DESKTOP_KEY = 'tarkovfieldbook.desktop';

const defaults = (): DesktopPrefs => ({
  followRaid: true,
  notify: { match: true, raid: true, quest: true, flea: true, insurance: true },
  tidyDays: 0,
  autoUpdate: true,
  maps: {},
});

/** Saved choices with only valid values. */
export function sanitizeDesktopPrefs(value: unknown): DesktopPrefs {
  const d = defaults();
  if (typeof value !== 'object' || value === null) return d;
  const v = value as Record<string, unknown>;
  const notify = (typeof v.notify === 'object' && v.notify !== null ? v.notify : {}) as Record<string, unknown>;
  const maps = typeof v.maps === 'object' && v.maps !== null ? Object.entries(v.maps) : [];
  return {
    followRaid: v.followRaid !== false,
    notify: Object.fromEntries(GAME_EVENTS.map((e) => [e, notify[e] !== false])) as Record<GameEvent, boolean>,
    tidyDays: typeof v.tidyDays === 'number' && Number.isInteger(v.tidyDays) && v.tidyDays >= 1 && v.tidyDays <= TIDY_LONGEST ? v.tidyDays : 0,
    autoUpdate: v.autoUpdate !== false,
    maps: Object.fromEntries(
      maps.filter((e): e is [string, string] => /^[\w ./-]{1,64}$/.test(e[0]) && typeof e[1] === 'string' && /^[a-z0-9-]{0,64}$/.test(e[1])).slice(-50),
    ),
  };
}

export const useDesktopPrefs = create<DesktopPrefs>()(
  persist(defaults, {
    name: DESKTOP_KEY,
    storage: createJSONStorage(() => localStorage),
    merge: (saved, current) => ({ ...current, ...sanitizeDesktopPrefs(saved) }),
  }),
);

/** Back to the choices of a first start (the tests). */
export const resetDesktopPrefs = () => useDesktopPrefs.setState(defaults());
