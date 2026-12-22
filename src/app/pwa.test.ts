// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadGameIds } from '../data/load.ts';
import { openLaunches, setupPwa, themeColor, usePwa } from './pwa.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  usePwa.setState({ install: null, offline: false });
});

describe('the installed app', () => {
  it('registers the service worker only in the built site', () => {
    const register = vi.fn(async () => ({}));
    Object.defineProperty(navigator, 'serviceWorker', { value: { register, addEventListener: vi.fn(), controller: null }, configurable: true });
    setupPwa({ base: '/TarkovFieldbook/', worker: false });
    expect(register).not.toHaveBeenCalled();
    setupPwa({ base: '/TarkovFieldbook/', worker: true });
    expect(register).toHaveBeenCalledWith('/TarkovFieldbook/sw.js');
  });

  it('has the worker save the game data read on a first visit, so that one visit is enough to start without a network', async () => {
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return new Response('{"tasks":{}}');
    });
    const worker = Object.assign(new EventTarget(), { register: vi.fn(async () => ({})), controller: null as object | null });
    Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
    setupPwa({ base: '/TarkovFieldbook/', worker: true });
    // The data is read before the worker has the page: nothing saves it.
    await loadGameIds();
    expect(fetched).toHaveLength(1);
    // The worker takes the page over: the data read so far is asked for again, through it this time.
    worker.dispatchEvent(new Event('controllerchange'));
    expect(fetched).toEqual([fetched[0], fetched[0]]);
    // Only that once: a later takeover (a newer build) changes nothing here.
    worker.dispatchEvent(new Event('controllerchange'));
    expect(fetched).toHaveLength(2);

    // A page the worker has from the start reads everything through it: nothing is asked for twice.
    const later = Object.assign(new EventTarget(), { register: vi.fn(async () => ({})), controller: {} });
    Object.defineProperty(navigator, 'serviceWorker', { value: later, configurable: true });
    setupPwa({ base: '/TarkovFieldbook/', worker: true });
    later.dispatchEvent(new Event('controllerchange'));
    expect(fetched).toHaveLength(2);
  });

  it('knows when there is no network', () => {
    setupPwa({ worker: false });
    dispatchEvent(new Event('offline'));
    expect(usePwa.getState().offline).toBe(true);
    dispatchEvent(new Event('online'));
    expect(usePwa.getState().offline).toBe(false);
  });

  it('keeps the browser’s offer to install the app until it is used', async () => {
    setupPwa({ worker: false });
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => ({ outcome: 'accepted' })) });
    dispatchEvent(offer);
    expect(offer.defaultPrevented).toBe(true);
    await usePwa.getState().install!();
    expect(offer.prompt).toHaveBeenCalled();
    expect(usePwa.getState().install).toBeNull();
  });

  it('gives the browser’s bar the theme’s background colour', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#1a1e17" />';
    document.documentElement.style.setProperty('--bg', '#e6d9bd');
    themeColor();
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#e6d9bd');
  });
});

describe('an installed app opened again while it is open', () => {
  /** Chrome's and Edge's queue of the addresses the app is opened with. */
  function launches() {
    let consumer: ((params: { targetURL?: string }) => void) | null = null;
    vi.stubGlobal('launchQueue', { setConsumer: (fn: typeof consumer) => (consumer = fn) });
    openLaunches();
    return (targetURL?: string) => consumer!({ targetURL });
  }

  afterEach(() => {
    window.location.hash = '';
  });

  it('goes to the page of a shortcut, and to a sync or friend link', () => {
    window.location.hash = '#/quests/debut';
    const launch = launches();
    // The address the app started with is the page already.
    launch(window.location.href);
    expect(window.location.hash).toBe('#/quests/debut');
    launch(new URL('#/map', window.location.href).href);
    expect(window.location.hash).toBe('#/map');
    launch(new URL(`#/friend/${'a'.repeat(22)}.${'k'.repeat(43)}`, window.location.href).href);
    expect(window.location.hash).toBe(`#/friend/${'a'.repeat(22)}.${'k'.repeat(43)}`);
  });

  it('stays on the page when opened from its icon', () => {
    window.location.hash = '#/hideout';
    const launch = launches();
    launch(new URL('#/map', window.location.href).href);
    launch(`${window.location.origin}${window.location.pathname}`);
    launch(undefined);
    expect(window.location.hash).toBe('#/map');
  });
});
