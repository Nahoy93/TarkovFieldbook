// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLive } from '../app/liveFlag.ts';
import { setFollowing } from '../app/logsFolder.ts';
import { NO_RAID, useRaid } from '../app/raid.ts';
import { useUI } from '../app/ui.tsx';
import { setupI18n } from '../i18n/index.ts';
import { updateReport, type UpdateReport } from './bridge.ts';
import { resetDesktopPrefs, sanitizeDesktopPrefs, useDesktopPrefs } from './prefs.ts';
import { resetDesktop, useDesktop } from './state.ts';
import { fakeShell } from './testing.ts';
import { AT_START, gameSeemsOn, installUpdate, lookForUpdate, QUIET_ENOUGH, startUpdates, TRIES } from './update.ts';

const toasts = () => useUI.getState().toasts.map((t) => t.title);
/** The shell of a program that updates itself, knowing what `update` says; GitHub names the same version. */
const updating = (update: Partial<UpdateReport> = {}) => {
  const known: UpdateReport = { on: true, version: null, quiet: null, tried: 0, ...update };
  return fakeShell({ update: known, out: known.version });
};
const acts = (shell: ReturnType<typeof fakeShell>) => shell.calls('update').map((a) => a.act);

let shell: ReturnType<typeof fakeShell> | null = null;
let stop: (() => void) | null = null;

/** The app starts, and what follows at once has happened. */
const start = async () => {
  stop = startUpdates();
  await vi.advanceTimersByTimeAsync(0);
};

beforeAll(() => {
  setupI18n('en');
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 17, 18, 30));
});

afterEach(() => {
  stop?.();
  stop = null;
  shell?.remove();
  shell = null;
  useUI.setState({ toasts: [] });
  useLive.setState({ on: false, resume: null });
  useRaid.setState(NO_RAID, true);
  resetDesktop();
  resetDesktopPrefs();
  localStorage.clear();
  vi.useRealTimers();
});

describe('a new version of the Windows app, as the app starts', () => {
  it('is installed without a question when the game has been silent for a while', async () => {
    shell = updating({ version: '0.2.0', quiet: QUIET_ENOUGH });
    await start();
    expect(shell.game.installed).toEqual(['0.2.0']);
    // Asked once more before the install: how long the game has been silent now.
    expect(acts(shell)).toEqual(['look', 'install']);
    expect(toasts()).toEqual([]);
  });

  it('is installed when there is no game on this computer to wait for', async () => {
    shell = updating({ version: '0.2.0', quiet: null });
    await start();
    expect(shell.game.installed).toEqual(['0.2.0']);
  });

  it('is left to the player when the game wrote to its logs a moment ago', async () => {
    shell = updating({ version: '0.2.0', quiet: QUIET_ENOUGH - 1 });
    await start();
    expect(shell.game.installed).toEqual([]);
    expect(acts(shell)).toEqual(['look']);
    expect(useDesktop.getState()).toMatchObject({ updates: true, newer: '0.2.0', updating: 'no' });
  });

  it('is left to the player when the game’s log tells of a raid or a queue, however silent the game', async () => {
    shell = updating({ version: '0.2.0', quiet: 3600 });
    useRaid.setState({ ...NO_RAID, phase: 'raid', since: Date.now() });
    await start();
    expect(shell.game.installed).toEqual([]);
    expect(useDesktop.getState()).toMatchObject({ newer: '0.2.0', updating: 'no' });
  });

  it('waits for the followed log to be read up to now, so a raid going on is known', async () => {
    shell = updating({ version: '0.2.0', quiet: 3600 });
    setFollowing(true);
    await start();
    // The log is still being read: nothing is decided, and nothing offered meanwhile.
    expect(acts(shell)).toEqual([]);
    expect(useDesktop.getState().updating).toBe('deciding');
    // It told of a raid.
    useRaid.setState({ ...NO_RAID, phase: 'matching', since: Date.now() });
    useLive.setState({ on: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.game.installed).toEqual([]);
    expect(useDesktop.getState().updating).toBe('no');
  });

  it('does not wait for ever for a log that is never read: the game’s folder may be gone', async () => {
    shell = updating({ version: '0.2.0', quiet: null });
    setFollowing(true);
    await start();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(shell.game.installed).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(shell.game.installed).toEqual(['0.2.0']);
  });

  it('is found by the shell a moment after the start, and installed just the same', async () => {
    shell = updating();
    await start();
    expect(acts(shell)).toEqual([]);
    expect(useDesktop.getState()).toMatchObject({ updates: true, newer: null });
    shell.game.out = '0.2.0';
    shell.game.update = { ...shell.game.update, version: '0.2.0' };
    await vi.advanceTimersByTimeAsync(4000);
    shell.tell({ t: 'update', version: '0.2.0' });
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.game.installed).toEqual(['0.2.0']);
  });
});

describe('a new version of the Windows app, at any other time', () => {
  it('is only told of when the app has been open a while: the player chooses when', async () => {
    shell = updating();
    await start();
    await vi.advanceTimersByTimeAsync(AT_START + 1);
    shell.game.out = '0.2.0';
    shell.game.update = { ...shell.game.update, version: '0.2.0' };
    shell.tell({ t: 'update', version: '0.2.0' });
    await vi.advanceTimersByTimeAsync(0);
    expect(acts(shell)).toEqual([]);
    expect(shell.game.installed).toEqual([]);
    expect(useDesktop.getState()).toMatchObject({ newer: '0.2.0', tried: 0, updating: 'no' });

    // The player says so: the shell installs it.
    await installUpdate();
    expect(shell.game.installed).toEqual(['0.2.0']);
    expect(useDesktop.getState()).toMatchObject({ newer: null, updating: 'no' });
  });

  it('is never installed by itself for a player who turned that off', async () => {
    useDesktopPrefs.setState({ autoUpdate: false });
    shell = updating({ version: '0.2.0', quiet: null });
    await start();
    expect(acts(shell)).toEqual([]);
    expect(useDesktop.getState()).toMatchObject({ newer: '0.2.0', updating: 'no' });
    await installUpdate();
    expect(shell.game.installed).toEqual(['0.2.0']);
  });

  it('is not begun by itself again once it did not take twice, but the player can still start it', async () => {
    shell = updating({ version: '0.2.0', quiet: null, tried: TRIES });
    await start();
    expect(acts(shell)).toEqual([]);
    expect(useDesktop.getState()).toMatchObject({ newer: '0.2.0', tried: TRIES });
    await installUpdate();
    expect(shell.game.installed).toEqual(['0.2.0']);
  });

  it('says so when the install fails, and knows how often it was begun', async () => {
    shell = updating({ version: '0.2.0', quiet: null });
    shell.game.installFails = true;
    await start();
    expect(shell.game.installed).toEqual([]);
    expect(toasts()).toEqual(['The new version could not be installed.']);
    expect(useDesktop.getState()).toMatchObject({ newer: '0.2.0', tried: 1, updating: 'no' });
    // By hand, a second time: the count is the shell's.
    await installUpdate();
    expect(useDesktop.getState()).toMatchObject({ newer: '0.2.0', tried: 2 });
    expect(toasts()).toHaveLength(2);
  });

  it('is gone when GitHub no longer names it at the moment of the install', async () => {
    shell = updating({ version: '0.2.0', quiet: 30 });
    await start();
    shell.game.out = null;
    await installUpdate();
    expect(shell.game.installed).toEqual([]);
    expect(useDesktop.getState()).toMatchObject({ newer: null, updating: 'no' });
    expect(toasts()).toEqual([]);
  });

  it('installs nothing when there is nothing newer, and not twice at once', async () => {
    shell = updating();
    await start();
    await installUpdate();
    expect(acts(shell)).toEqual([]);
    shell.game.update = { ...shell.game.update, version: '0.2.0' };
    shell.game.out = '0.2.0';
    useDesktop.setState({ newer: '0.2.0' });
    await Promise.all([installUpdate(), installUpdate()]);
    expect(acts(shell)).toEqual(['install']);
  });
});

describe('looking for a new version from the settings', () => {
  it('asks GitHub through the shell, and says what it found', async () => {
    shell = updating();
    await start();
    expect(await lookForUpdate()).toBe('newest');
    shell.game.out = '0.3.0';
    expect(await lookForUpdate()).toBe('newer');
    expect(useDesktop.getState()).toMatchObject({ newer: '0.3.0', tried: 0 });
    expect(acts(shell)).toEqual(['check', 'check']);
    // Looking installs nothing.
    expect(shell.game.installed).toEqual([]);
    // No answer from GitHub: what was known stays.
    shell.game.out = undefined;
    expect(await lookForUpdate()).toBe('failed');
    expect(useDesktop.getState().newer).toBe('0.3.0');
  });
});

describe('a program built without the key its updates are signed with', () => {
  it('asks nothing and installs nothing', async () => {
    shell = fakeShell();
    await start();
    shell.tell({ t: 'logs' });
    await vi.advanceTimersByTimeAsync(AT_START);
    expect(acts(shell)).toEqual([]);
    expect(useDesktop.getState()).toMatchObject({ updates: false, newer: null });
    expect(await lookForUpdate()).toBe('failed');
    await installUpdate();
    expect(shell.game.installed).toEqual([]);
  });
});

describe('what the site takes from the shell about updates', () => {
  it('judges whether the game seems to be running by its log alone', () => {
    expect(gameSeemsOn(null, 'idle')).toBe(false);
    expect(gameSeemsOn(QUIET_ENOUGH, 'idle')).toBe(false);
    expect(gameSeemsOn(QUIET_ENOUGH - 1, 'idle')).toBe(true);
    expect(gameSeemsOn(0, 'idle')).toBe(true);
    for (const phase of ['loading', 'matching', 'found', 'countdown', 'raid'] as const) expect(gameSeemsOn(null, phase)).toBe(true);
  });

  it('uses only what makes sense, whatever it is told', () => {
    const nothing: UpdateReport = { on: false, version: null, quiet: null, tried: 0 };
    for (const odd of [null, undefined, 'on', 7, [], {}]) expect(updateReport(odd)).toEqual(nothing);
    expect(updateReport({ on: true, version: '0.2.0', quiet: 700, tried: 1 })).toEqual({ on: true, version: '0.2.0', quiet: 700, tried: 1 });
    expect(updateReport({ on: 'yes', version: '<b>1.0.0</b>', quiet: -5, tried: 1.5 })).toEqual(nothing);
    expect(updateReport({ on: true, version: 'newest', quiet: Number.NaN, tried: -1 })).toEqual({ ...nothing, on: true });
    expect(updateReport({ version: '1.0.0-beta.1' }).version).toBe('1.0.0-beta.1');
    expect(updateReport({ version: '1.0' }).version).toBeNull();
  });

  it('hears of a new version by its number only', async () => {
    shell = updating();
    await start();
    await vi.advanceTimersByTimeAsync(AT_START + 1);
    for (const detail of [{ t: 'update' }, { t: 'update', version: 7 }, { t: 'update', version: 'javascript:alert(1)' }, { t: 'update', version: '' }])
      window.dispatchEvent(new CustomEvent('tfb-shell', { detail }));
    expect(useDesktop.getState().newer).toBeNull();
    shell.tell({ t: 'update', version: '0.2.0' });
    expect(useDesktop.getState().newer).toBe('0.2.0');
  });

  it('installs by itself unless the saved choice says no', () => {
    expect(sanitizeDesktopPrefs({}).autoUpdate).toBe(true);
    expect(sanitizeDesktopPrefs({ autoUpdate: 'no' }).autoUpdate).toBe(true);
    expect(sanitizeDesktopPrefs({ autoUpdate: false }).autoUpdate).toBe(false);
  });
});
