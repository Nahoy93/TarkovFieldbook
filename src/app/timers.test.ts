// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupI18n } from '../i18n/index.ts';
import { emptyProfile, MODES } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { fakeShell } from '../desktop/testing.ts';
import { askToNotify, doneText, notify, startTimer, untold, useTimerAlerts, withTime } from './timers.ts';
import { useUI } from './ui.tsx';

const NAMES: Record<string, string> = { generator: 'Generator', lavatory: 'Lavatory', workbench: 'Workbench' };
const name = (id: string) => NAMES[id] ?? id;
const NOW = new Date('2026-12-14T12:00:00Z').getTime();
const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
const toastTitles = () => useUI.getState().toasts.map((t) => t.title);

/** The browser's notifications, allowed: each one shown is kept. */
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static shown: string[] = [];
  static requestPermission = vi.fn(async () => FakeNotification.permission);
  onclick: (() => void) | null = null;
  constructor(title: string) {
    FakeNotification.shown.push(title);
  }
  close() {}
}

beforeAll(() => {
  setupI18n('en');
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal('Notification', FakeNotification);
  FakeNotification.shown = [];
  act(() => useStore.getState().setLang('en'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(() => {
    const s = useStore.getState();
    for (const mode of MODES) s.resetProfile(mode);
    s.setMode('pvp');
    useUI.setState({ toasts: [] });
  });
});

describe('countdowns', () => {
  it('says once when a countdown ends, with a notification, in any mode', async () => {
    act(() => {
      const s = useStore.getState();
      s.setTimer('build:generator', { level: 2, doneAt: at(60) });
      s.setTimer('craft:lavatory', { name: 'Moonshine', doneAt: at(120) }, 'pve');
    });
    renderHook(() => useTimerAlerts(name));
    expect(toastTitles()).toEqual([]);

    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(toastTitles()).toEqual(['Generator level 2 is done']);
    expect(FakeNotification.shown).toEqual(['Generator level 2 is done']);
    expect(useStore.getState().profiles.pvp.timers['build:generator']).toEqual({ level: 2, doneAt: at(60), told: true });

    // The other mode's countdown says which mode it belongs to.
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(toastTitles()).toEqual(['Moonshine is ready in Lavatory (PvE)']);
    expect(FakeNotification.shown).toEqual(['Generator level 2 is done', 'Moonshine is ready in Lavatory (PvE)']);

    // Told once.
    await act(() => vi.advanceTimersByTimeAsync(600_000));
    expect(FakeNotification.shown).toHaveLength(2);
  });

  it('says in one message what ended while the app was closed, without a notification', () => {
    act(() => {
      const s = useStore.getState();
      s.setTimer('build:generator', { level: 2, doneAt: at(-3600) });
      s.setTimer('craft:workbench', { doneAt: at(-300) });
      s.setTimer('craft:lavatory', { doneAt: at(-60), told: true });
    });
    const first = renderHook(() => useTimerAlerts(name));
    expect(useUI.getState().toasts).toMatchObject([
      { title: '2 done while the app was closed', sub: 'Generator level 2 is done · The craft in Workbench is ready' },
    ]);
    expect(FakeNotification.shown).toEqual([]);
    first.unmount();

    // The next start says nothing again.
    act(() => useUI.setState({ toasts: [] }));
    renderHook(() => useTimerAlerts(name));
    expect(toastTitles()).toEqual([]);
  });

  it('looks again when the page shows, after a computer slept', () => {
    act(() => useStore.getState().setTimer('craft:workbench', { name: 'Weapon parts', doneAt: at(600) }));
    renderHook(() => useTimerAlerts(name));
    // The clock jumps without the waiting timer having run.
    vi.setSystemTime(NOW + 3_600_000);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(toastTitles()).toEqual(['Weapon parts is ready in Workbench']);
  });

  it('shows only a message where the browser has no notifications', async () => {
    vi.stubGlobal('Notification', undefined);
    act(() => useStore.getState().setTimer('build:generator', { level: 1, doneAt: at(30) }));
    renderHook(() => useTimerAlerts(name));
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(toastTitles()).toEqual(['Generator level 1 is done']);
    expect(FakeNotification.shown).toEqual([]);
  });

  it('shows Windows’ own notification in the Windows app, where nothing has to be allowed first', async () => {
    // The app's web view has no notifications of its own to ask for.
    vi.stubGlobal('Notification', undefined);
    const shell = fakeShell();
    try {
      act(() => startTimer('build:generator', { level: 1, doneAt: at(30) }));
      expect(askToNotify()).toBeUndefined();
      renderHook(() => useTimerAlerts(name));
      await act(() => vi.advanceTimersByTimeAsync(31_000));
      expect(toastTitles()).toEqual(['Generator level 1 is done']);
      expect(shell.notices).toEqual([{ title: 'Generator level 1 is done' }]);
      // With a line of its own (a friend's message).
      await notify('From Vän', 'chat:room', 'Hej');
      expect(shell.notices.at(-1)).toEqual({ title: 'From Vän', body: 'Hej' });
      // The shell holds notifications to a few a minute: one too many is just not shown.
      Object.defineProperty(window, '__tfbShell', { value: { invoke: () => Promise.reject('too-many') }, configurable: true });
      await expect(notify('One more', 'x')).resolves.toBeUndefined();
    } finally {
      shell.remove();
    }
  });

  it('lists what is not told yet, soonest first, and starts a countdown again untold', () => {
    const profiles = { pvp: emptyProfile(), pve: emptyProfile(), seasonal: emptyProfile() };
    profiles.pvp.timers = { 'build:generator': { level: 2, doneAt: at(300) }, 'craft:lavatory': { doneAt: at(100), told: true } };
    profiles.seasonal.timers = { 'craft:workbench': { doneAt: at(200) } };
    expect(untold(profiles).map((x) => `${x.mode} ${x.key}`)).toEqual(['seasonal craft:workbench', 'pvp build:generator']);
    expect(withTime({ doneAt: at(-5), told: true, name: 'Bitcoin' }, 90, NOW)).toEqual({ doneAt: at(90), name: 'Bitcoin' });
    expect(doneText('build:generator', { level: 3, doneAt: at(0) }, name)).toBe('Generator level 3 is done');
    expect(doneText('craft:scav-case', { doneAt: at(0) }, name)).toBe('The craft in scav-case is ready');
  });
});
