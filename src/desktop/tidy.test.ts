// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUI } from '../app/ui.tsx';
import { setupI18n } from '../i18n/index.ts';
import { ShellError } from './bridge.ts';
import { resetDesktopPrefs, sanitizeDesktopPrefs, useDesktopPrefs } from './prefs.ts';
import { fakeShell } from './testing.ts';
import { countOld, startTidy, tidy, tidyByItself } from './tidy.ts';

const TODAY = new Date(2026, 11, 17, 18, 30);
const shot = (date: string) => `${date}[18-22]_10.5, 2, -20_0, 0.70711, 0, 0.70711_9.81 (0).png`;
const SHOTS = [shot('2026-11-01'), shot('2026-12-01'), shot('2026-12-10'), shot('2026-12-17'), 'holiday 2020.png'];
const toasts = () => useUI.getState().toasts.map((t) => t.title);

let shell: ReturnType<typeof fakeShell>;
let stop: (() => void) | null = null;

beforeAll(() => {
  setupI18n('en');
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(TODAY);
  shell = fakeShell({ shots: [...SHOTS], today: TODAY });
});

afterEach(() => {
  stop?.();
  stop = null;
  useUI.setState({ toasts: [] });
  resetDesktopPrefs();
  localStorage.clear();
  shell.remove();
  vi.useRealTimers();
});

describe('old screenshots, in the Windows app', () => {
  it('are counted without one being moved', async () => {
    expect(await countOld(14)).toBe(2);
    expect(await countOld(30)).toBe(1);
    expect(await countOld(90)).toBe(0);
    expect(shell.game.shots).toEqual(SHOTS);
    expect(shell.game.bin).toEqual([]);
    expect(shell.calls('tidy')).toEqual([
      { days: 14, dry: true },
      { days: 30, dry: true },
      { days: 90, dry: true },
    ]);
  });

  it('go to the recycle bin, and the app says how many went', async () => {
    expect(await tidy(14)).toEqual({ found: 2, moved: 2 });
    expect(shell.game.bin).toEqual([shot('2026-11-01'), shot('2026-12-01')]);
    expect(shell.game.shots).toEqual([shot('2026-12-10'), shot('2026-12-17'), 'holiday 2020.png']);
    expect(toasts()).toEqual(['2 old screenshots moved to the recycle bin']);
    // Nothing more to move: nothing more is said.
    expect(await tidy(14)).toEqual({ found: 0, moved: 0 });
    expect(toasts()).toHaveLength(1);
  });

  it('are left alone as long as the player has not chosen a number of days', async () => {
    expect(useDesktopPrefs.getState().tidyDays).toBe(0);
    stop = startTidy();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(shell.calls('tidy')).toEqual([]);
    expect(shell.game.shots).toEqual(SHOTS);
  });

  it('are tidied when the app starts and a few times a day, with the days chosen', async () => {
    useDesktopPrefs.setState({ tidyDays: 30 });
    stop = startTidy();
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.game.bin).toEqual([shot('2026-11-01')]);
    expect(toasts()).toEqual(['1 old screenshot moved to the recycle bin']);

    // The player chooses fewer days: the next look uses them.
    useDesktopPrefs.setState({ tidyDays: 3 });
    await vi.advanceTimersByTimeAsync(6 * 60 * 60_000);
    expect(shell.game.bin).toEqual([shot('2026-11-01'), shot('2026-12-01'), shot('2026-12-10')]);
    expect(shell.calls('tidy').at(-1)).toEqual({ days: 3, dry: false });

    // Stopped: no more looks.
    stop();
    stop = null;
    const asked = shell.calls('tidy').length;
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(shell.calls('tidy')).toHaveLength(asked);
  });

  it('say nothing when a look by itself fails, and tell the caller when one asked for does', async () => {
    shell.game.shots = null;
    useDesktopPrefs.setState({ tidyDays: 7 });
    await expect(tidyByItself()).resolves.toBeUndefined();
    expect(toasts()).toEqual([]);
    await expect(tidy(7)).rejects.toMatchObject({ code: 'no-folder' });
    await expect(countOld(0)).rejects.toBeInstanceOf(ShellError);
    await expect(countOld(0)).rejects.toMatchObject({ code: 'bad-days' });
  });

  it('take only a whole number of days from 1 to 365 from what was saved', () => {
    for (const bad of [-1, 0, 0.5, 366, '7', null, Number.NaN]) expect(sanitizeDesktopPrefs({ tidyDays: bad }).tidyDays).toBe(0);
    expect(sanitizeDesktopPrefs({ tidyDays: 1 }).tidyDays).toBe(1);
    expect(sanitizeDesktopPrefs({ tidyDays: 365 }).tidyDays).toBe(365);
  });
});
