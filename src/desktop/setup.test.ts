// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startLive, stopLive } from '../app/live.ts';
import { useLive } from '../app/liveFlag.ts';
import { setFollowing, wasFollowing } from '../app/logsFolder.ts';
import { stopShots, useShots } from '../app/shots.ts';
import { setupI18n } from '../i18n/index.ts';
import { MODES } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { resetKeys } from './keys.ts';
import { answerOffer, changeFolder, setupDesktop } from './setup.ts';
import { resetDesktop, useDesktop } from './state.ts';
import { fakeShell } from './testing.ts';

// Debut by the game's id.
const DEBUT = '5936d90786f7742b1420ba5b';
vi.mock('../data/load.ts', async (original) => ({ ...(await original<typeof import('../data/load.ts')>()), loadGameIds: async () => ({ [DEBUT]: 'debut' }) }));

const EVENING = 'log_2026.12.17_18-03-22_1.0.0.5.42334';
const line = (time: string, text: string) => `2026-12-17 ${time} +01:00|1.0.0.5.42334|Info|${text}\n`;
const quest = (time: string, type: number, id: string) =>
  `${line(time, 'push-notifications|Got notification | ChatMessageReceived')}${JSON.stringify({ message: { _id: id, type, templateId: `${DEBUT} successMessageText` } }, null, 2)}\n`;
const session = (mode: string) => ({
  'application.log': line('18:04:00.000', `application|Session mode: ${mode}`) + line('18:04:01.000', 'application|SelectProfile ProfileId:66aa11bb22cc33dd44ee5600 AccountId:1234567'),
  'notifications.log': '',
});
const shot = (time: string) => `2026-12-17[${time}]_10.5, 2, -20_0, 0.70711, 0, 0.70711_9.81 (0).png`;

let stop: (() => void) | null = null;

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
  stopLive();
  stopShots();
  localStorage.clear();
  vi.useRealTimers();
  delete (window as { __tfbShell?: unknown }).__tfbShell;
  resetDesktop();
  resetKeys();
  const s = useStore.getState();
  for (const mode of MODES) s.resetProfile(mode);
  s.setMode('pvp');
});

describe('the Windows app’s first start', () => {
  it('offers to follow the game its shell found, and follows the log and the screenshots on a yes', async () => {
    const shell = fakeShell({ logs: { [EVENING]: session('Pve') }, shots: [shot('18-21')] });
    stop = setupDesktop();
    await vi.advanceTimersByTimeAsync(0);
    expect(useDesktop.getState()).toMatchObject({ version: '0.1.0', offer: true });
    // Nothing is followed, and the shell watches no folder, until the player says yes.
    expect(shell.watching()).toEqual({ logs: false, shots: false });
    expect(useLive.getState().on).toBe(false);

    expect(await answerOffer(true)).toEqual({ logs: true, shots: true });
    expect(useDesktop.getState().offer).toBe(false);
    expect(useLive.getState().on).toBe(true);
    expect(useShots.getState()).toMatchObject({ on: true, shot: { name: shot('18-21') } });
    expect(shell.watching()).toEqual({ logs: true, shots: true });
    expect(wasFollowing()).toBe(true);
    expect(wasFollowing('shots')).toBe(true);

    // The game logs a quest as done while it is in front: the shell says the log grew, and the quest is ticked off in the session's mode.
    shell.game.logs![EVENING]['notifications.log'] += quest('18:31:00.000', 12, 'm1');
    shell.tell({ t: 'logs' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useStore.getState().profiles.pve.tasks).toEqual({ debut: 'done' });
    expect(useStore.getState().profiles.pvp.tasks).toEqual({});

    // Stopped: the shell is told to watch the screenshots only.
    stopLive();
    expect(shell.watching()).toEqual({ logs: false, shots: true });
  });

  it('asks once: a no is remembered, and so is a yes', async () => {
    fakeShell({ logs: { [EVENING]: session('Regular') } });
    stop = setupDesktop();
    await vi.advanceTimersByTimeAsync(0);
    expect(useDesktop.getState().offer).toBe(true);
    expect(await answerOffer(false)).toEqual({ logs: false, shots: false });
    expect(useLive.getState().on).toBe(false);

    stop();
    resetDesktop();
    stop = setupDesktop();
    await vi.advanceTimersByTimeAsync(0);
    expect(useDesktop.getState().offer).toBe(false);
  });

  it('offers nothing when the game was not found, or when it is followed already', async () => {
    fakeShell({ logs: null });
    stop = setupDesktop();
    await vi.advanceTimersByTimeAsync(0);
    expect(useDesktop.getState()).toMatchObject({ offer: false, logs: { there: false, path: null } });
    await expect(startLive()).rejects.toMatchObject({ name: 'NotFoundError' });

    stop();
    resetDesktop();
    fakeShell({ logs: { [EVENING]: session('Regular') } });
    setFollowing(true);
    stop = setupDesktop();
    await vi.advanceTimersByTimeAsync(0);
    expect(useDesktop.getState().offer).toBe(false);
  });

  it('starts the shell from nothing when the page loaded again: no folder watched, no key held, until the page says so', async () => {
    const shell = fakeShell({ logs: { [EVENING]: session('Regular') } });
    stop = setupDesktop();
    await vi.advanceTimersByTimeAsync(0);
    expect(shell.calls('watch')).toEqual([{ logs: false, shots: false }]);
    expect(shell.calls('keys')).toEqual([{ want: { on: false } }]);
  });
});

describe('changing a folder in the Windows app', () => {
  it('follows the new Logs folder anew: what it holds already is not told as news', async () => {
    const shell = fakeShell({ logs: { [EVENING]: session('Pve') }, picks: { logs: { [EVENING]: { ...session('Pve'), 'notifications.log': quest('18:10:00.000', 12, 'old') } } } });
    stop = setupDesktop();
    await startLive();
    expect(await changeFolder('logs')).toMatchObject({ chosen: true });
    expect(useLive.getState().on).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(useStore.getState().profiles.pve.tasks).toEqual({});

    shell.game.logs![EVENING]['notifications.log'] += quest('18:31:00.000', 12, 'm1');
    shell.tell({ t: 'logs' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useStore.getState().profiles.pve.tasks).toEqual({ debut: 'done' });

    // The picker closed: nothing changes.
    shell.game.picks = {};
    expect(await changeFolder('logs')).toBeNull();
    // The player's choice dropped: the shell's own find again.
    expect(await changeFolder('logs', true)).toMatchObject({ chosen: false });
    expect(shell.calls('find')).toEqual([{ kind: 'logs', forget: true }]);
  });
});
