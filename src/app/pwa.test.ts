// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openLaunches, setupPwa, themeColor, usePwa } from './pwa.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  usePwa.setState({ install: null, offline: false });
});

describe('the installed app', () => {
  it('registers the service worker only in the built site', () => {
    const register = vi.fn(async () => ({}));
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });
    setupPwa({ base: '/TarkovFieldbook/', worker: false });
    expect(register).not.toHaveBeenCalled();
    setupPwa({ base: '/TarkovFieldbook/', worker: true });
    expect(register).toHaveBeenCalledWith('/TarkovFieldbook/sw.js');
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
