// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AWAY, CHECK_EVERY, checkForUpdate, isNewer, siteBuild, useUpdates, watchUpdates } from './updates.ts';

/** A build's id, as the build makes it: its time in base 36. */
const at = (ms: number) => ms.toString(36);
const DAY = 86_400_000;
/**
 * This app's own build (__BUILD_ID__: the time the test run started) and builds a day after and before
 * it. Not fixed dates: the nightly build runs the tests, and a fixed "newer" build is older than the app
 * from the day after it on.
 */
const MINE = __BUILD_ID__;
const NEWER = at(parseInt(MINE, 36) + DAY);
const OLDER = at(parseInt(MINE, 36) - DAY);

/** The site's version.json says this build (null: the site cannot be reached). */
function site(build: string | null) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
    if (build === null) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ build }));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useUpdates.setState({ next: null, dismissed: null });
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});

describe('the build the site has now', () => {
  it('is read from version.json, past every saved copy', async () => {
    const fetch = site(NEWER);
    expect(await siteBuild('/TarkovFieldbook/')).toBe(NEWER);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toMatch(/^\/TarkovFieldbook\/version\.json\?t=\d+$/);
    expect(init).toEqual({ cache: 'no-store' });
  });

  it('is nothing without a network, from a site without the file, or from a file that is not one', async () => {
    site(null);
    expect(await siteBuild('/')).toBe('');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Not found', { status: 404 })));
    expect(await siteBuild('/')).toBe('');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>')));
    expect(await siteBuild('/')).toBe('');
    for (const value of [{}, { build: 42 }, { build: '<b>' }, null, 'build']) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(value))));
      expect(await siteBuild('/')).toBe('');
    }
  });

  it('is newer by its time: an older one still served for a moment is not', () => {
    expect(isNewer(NEWER, MINE)).toBe(true);
    expect(isNewer(MINE, MINE)).toBe(false);
    expect(isNewer(OLDER, MINE)).toBe(false);
  });
});

describe('looking for a newer build', () => {
  it('offers a newer build, and says when there is none or the site cannot be reached', async () => {
    site(MINE);
    expect(await checkForUpdate(MINE)).toBe('current');
    expect(useUpdates.getState().next).toBeNull();
    site(null);
    expect(await checkForUpdate(MINE)).toBe('failed');
    site(NEWER);
    expect(await checkForUpdate(MINE)).toBe('newer');
    expect(useUpdates.getState().next).toBe(NEWER);
  });
});

describe('an app left open', () => {
  let stop = () => undefined as void;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    // The clock only measures how long the app is hidden: the builds above do not depend on it.
    vi.setSystemTime(Date.parse('2026-12-14T12:00:00Z'));
  });
  afterEach(() => stop());

  it('loads a newer build at once when it shows again after a while', async () => {
    const fetch = site(NEWER);
    const reload = vi.fn();
    stop = watchUpdates({ on: true, reload });
    setVisibility('hidden');
    vi.setSystemTime(Date.now() + AWAY);
    setVisibility('visible');
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not look when it was away only a moment, nor load a build that is not newer', async () => {
    const fetch = site(MINE);
    const reload = vi.fn();
    stop = watchUpdates({ on: true, reload });
    setVisibility('hidden');
    vi.setSystemTime(Date.now() + AWAY - 1000);
    setVisibility('visible');
    expect(fetch).not.toHaveBeenCalled();
    setVisibility('hidden');
    vi.setSystemTime(Date.now() + AWAY);
    setVisibility('visible');
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(reload).not.toHaveBeenCalled();
    expect(useUpdates.getState().next).toBeNull();
  });

  it('looks every half hour while it shows, and offers a newer build in use instead of loading it', async () => {
    const fetch = site(NEWER);
    const reload = vi.fn();
    stop = watchUpdates({ on: true, reload });
    vi.advanceTimersByTime(CHECK_EVERY - 1);
    expect(fetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    await vi.waitFor(() => expect(useUpdates.getState().next).toBe(NEWER));
    expect(reload).not.toHaveBeenCalled();
    // Hidden, it does not look.
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    vi.advanceTimersByTime(CHECK_EVERY);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('looks when a newer build took over from another window', async () => {
    const worker = new EventTarget();
    Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
    try {
      const fetch = site(NEWER);
      stop = watchUpdates({ on: true, reload: vi.fn() });
      worker.dispatchEvent(new Event('controllerchange'));
      await vi.waitFor(() => expect(useUpdates.getState().next).not.toBeNull());
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      // @ts-expect-error: jsdom has no service worker; the stand-in goes again.
      delete navigator.serviceWorker;
    }
  });

  it('does nothing outside the built site', () => {
    const fetch = site(NEWER);
    stop = watchUpdates({ on: false, reload: vi.fn() });
    vi.advanceTimersByTime(CHECK_EVERY * 2);
    expect(fetch).not.toHaveBeenCalled();
  });
});
