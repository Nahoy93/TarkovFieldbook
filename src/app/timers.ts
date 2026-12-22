/**
 * Countdowns in the hideout: a level being built, or something being made. When one is done the app
 * says so, with a notification from the system where the browser allows it (the Windows app shows
 * Windows' own, and asks nothing). Only while the app is open: a web page cannot wake itself, so a
 * countdown that ends while it is closed is told at the next start.
 */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import type { GameMode } from '../data/types.ts';
import { ask, inShell } from '../desktop/bridge.ts';
import i18n from '../i18n/index.ts';
import { MODES, parseTimerKey, type Profile, type Timer } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { appleDevice, installed } from './pwa.ts';
import { toast } from './ui.tsx';

/** Stations that make things in the game (crafts, bitcoins, scav case runs, the circle's offerings). */
export const MAKERS = new Set([
  'workbench',
  'lavatory',
  'medstation',
  'nutrition-unit',
  'intelligence-center',
  'booze-generator',
  'water-collector',
  'bitcoin-farm',
  'scav-case',
  'cultist-circle',
]);

/** setTimeout waits at most this long (about 24 days). */
const LONGEST = 2 ** 31 - 1;

/**
 * Whether a notification can come: on, not asked yet, turned off in the browser, an iPhone or iPad
 * that has them only in the installed app, or a browser without them.
 */
export type NotifyState = 'on' | 'ask' | 'off' | 'apple' | 'none';

function notifyState(): NotifyState {
  if (inShell()) return 'on';
  if (typeof Notification === 'undefined') return typeof navigator !== 'undefined' && appleDevice() && !installed() ? 'apple' : 'none';
  return Notification.permission === 'granted' ? 'on' : Notification.permission === 'denied' ? 'off' : 'ask';
}

export const useNotify = create<{ state: NotifyState }>(() => ({ state: notifyState() }));

/** Asks the browser for notifications. It needs a click, so it is asked when a countdown starts. */
export function askToNotify() {
  if (inShell() || typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  void Notification.requestPermission().then(
    () => useNotify.setState({ state: notifyState() }),
    () => undefined,
  );
}

/** The countdown with a new time left, not told yet. */
export function withTime(timer: Timer, seconds: number, now = Date.now()): Timer {
  const next: Timer = { ...timer, doneAt: new Date(now + seconds * 1000).toISOString() };
  delete next.told;
  return next;
}

/** Starts or changes a countdown of the active mode; the browser asks about notifications the first time. */
export function startTimer(key: string, timer: Timer) {
  useStore.getState().setTimer(key, timer);
  askToNotify();
}

/** What a finished countdown says: "Generator level 2 is done", "Moonshine is ready in Booze generator". */
export function doneText(key: string, timer: Timer, name: (stationId: string) => string): string {
  const at = parseTimerKey(key);
  const station = at ? name(at.station) : key;
  if (at?.kind === 'build') return i18n.t('timers.built', { station, level: timer.level });
  return timer.name ? i18n.t('timers.made', { name: timer.name, station }) : i18n.t('timers.madeAt', { station });
}

interface Untold {
  mode: GameMode;
  key: string;
  timer: Timer;
  /** When it is done, in milliseconds. */
  at: number;
}

/** The countdowns not told yet, of every mode, soonest first. */
export function untold(profiles: Record<GameMode, Profile>): Untold[] {
  const out: Untold[] = [];
  for (const mode of MODES)
    for (const [key, timer] of Object.entries(profiles[mode].timers)) if (!timer.told) out.push({ mode, key, timer, at: Date.parse(timer.doneAt) });
  return out.sort((a, b) => a.at - b.at);
}

/**
 * A notification from the system, through the service worker where there is one (Android needs that),
 * when the player allowed them (the hideout's countdowns ask; the chat uses them once allowed). The
 * Windows app's shell shows it as a Windows notification.
 */
export async function notify(title: string, tag: string, body?: string) {
  if (inShell()) {
    // Too many in a minute, or Windows has them turned off: the message in the app is enough.
    await ask('notify', { title, ...(body && { body }) }).catch(() => undefined);
    return;
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const options: NotificationOptions = { tag, icon: `${import.meta.env.BASE_URL}icons/icon-192.png`, lang: i18n.language, ...(body && { body }) };
  try {
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker) {
      await worker.showNotification(title, options);
      return;
    }
  } catch {
    // The page's own notification, below.
  }
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // The message in the app is enough.
  }
}

/**
 * Tells the player which countdowns are done and marks them told. Those that ended while the app was
 * closed get one message when it starts; the others a message and a notification each.
 */
function tell(done: Untold[], startup: boolean, name: (stationId: string) => string) {
  const store = useStore.getState();
  const texts = done.map((d) => {
    const text = doneText(d.key, d.timer, name);
    return d.mode === store.settings.mode ? text : `${text} (${i18n.t(`modes.${d.mode}`)})`;
  });
  for (const d of done) store.setTimer(d.key, { ...d.timer, told: true }, d.mode);
  if (startup) {
    toast({ title: i18n.t('timers.whileClosed', { count: done.length }), sub: texts.join(' · '), icon: 'clock' });
    return;
  }
  done.forEach((d, i) => {
    toast({ title: texts[i], icon: 'clock' });
    void notify(texts[i], `${d.mode}:${d.key}`);
  });
}

/** Watches the countdowns of every mode while the app is open, and tells when one is done. */
export function useTimerAlerts(name: (stationId: string) => string) {
  const profiles = useStore((s) => s.profiles);
  const [tick, setTick] = useState(0);
  const startup = useRef(true);
  const names = useRef(name);
  useEffect(() => {
    names.current = name;
  });
  // A computer that slept or a tab the browser paused: look again when the page shows.
  useEffect(() => {
    const again = () => {
      useNotify.setState({ state: notifyState() });
      setTick((n) => n + 1);
    };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);
  useEffect(() => {
    const now = Date.now();
    const list = untold(profiles);
    const first = startup.current;
    startup.current = false;
    const done = list.filter((d) => d.at <= now);
    if (done.length) {
      // Marking them told changes the profiles, which runs this again for the next one.
      tell(done, first, names.current);
      return;
    }
    if (!list.length) return;
    const id = setTimeout(() => setTick((n) => n + 1), Math.min(list[0].at - now + 200, LONGEST));
    return () => clearTimeout(id);
  }, [profiles, tick]);
}

/** The time now, again every `every` milliseconds: for countdowns on the screen. */
export function useNow(every = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}
