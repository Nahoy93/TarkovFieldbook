/**
 * Old screenshots to the recycle bin (the Windows app, and only when the player turned it on): the
 * screenshots with a position in their name that are older than a number of days. The shell finds
 * them and moves them (desktop/src-tauri/src/tidy.rs); the site only says how many days, when the
 * app starts and now and then while it runs.
 */
import { toast } from '../app/ui.tsx';
import i18n from '../i18n/index.ts';
import { ask } from './bridge.ts';
import { TIDY_LONGEST, useDesktopPrefs } from './prefs.ts';

/** What a run found and did. */
export interface Tidied {
  /** How many screenshots are older than the days asked. */
  found: number;
  /** How many of them were moved to the recycle bin now. */
  moved: number;
}

/** The numbers of days the settings offer. */
export const TIDY_DAYS = [1, 3, 7, 14, 30, 90, TIDY_LONGEST] as const;

/** Looks again this often while the app runs: screenshots grow old one by one. */
const EVERY = 6 * 60 * 60_000;

const sane = (t: unknown): Tidied => {
  const v = (typeof t === 'object' && t !== null ? t : {}) as Record<string, unknown>;
  const count = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : 0);
  return { found: count(v.found), moved: count(v.moved) };
};

/** How many screenshots are older than `days` days now: nothing is moved. */
export const countOld = async (days: number): Promise<number> => sane(await ask('tidy', { days, dry: true })).found;

/** Moves the screenshots older than `days` days to the recycle bin, and says so when some went. */
export async function tidy(days: number): Promise<Tidied> {
  const done = sane(await ask('tidy', { days, dry: false }));
  if (done.moved > 0) toast({ title: i18n.t('desktop.tidy.moved', { count: done.moved }), icon: 'check' });
  return done;
}

/** A run by itself, with the days the player chose: nothing when it is off, and no word of a failure. */
export async function tidyByItself(): Promise<void> {
  const days = useDesktopPrefs.getState().tidyDays;
  if (days > 0) await tidy(days).catch(() => undefined);
}

/** Tidies when the app starts and now and then while it runs. Returns how to stop. */
export function startTidy(): () => void {
  void tidyByItself();
  const timer = setInterval(() => void tidyByItself(), EVERY);
  return () => clearInterval(timer);
}
