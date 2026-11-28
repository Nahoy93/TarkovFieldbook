import { afterEach, describe, expect, it, vi } from 'vitest';
import { fixtureBundle, fixtureWikiGet } from './data/fixtures.ts';
import { WIKI_AGENT, WIKI_API } from './data/wiki.ts';
import { readWiki, snapshotOf } from './fetch-data.ts';

const TODAY = '2026-11-28';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readWiki', () => {
  it('reads the wiki API with a generic user agent and no contact details', async () => {
    const store = fixtureWikiGet();
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => new Response(JSON.stringify(await store(url))));
    vi.stubGlobal('fetch', fetch);

    const wiki = await readWiki({ log: () => {}, pause: async () => {}, today: TODAY });
    expect(wiki.quests.size).toBeGreaterThan(10);
    expect(fetch.mock.calls.every(([url]) => url.startsWith(`${WIKI_API}?`))).toBe(true);
    const headers = fetch.mock.calls.map(([, init]) => (init?.headers as Record<string, string> | undefined)?.['user-agent']);
    expect(new Set(headers)).toEqual(new Set([WIKI_AGENT]));
    expect(WIKI_AGENT).not.toMatch(/@|https?:/);
  });
});

describe('snapshotOf', () => {
  it('builds each mode from one reading of the wiki', async () => {
    const wiki = await fixtureBundle(TODAY, '2026-11-28T04:00:00Z');
    const pvp = snapshotOf(wiki, 'pvp', TODAY, 'fixtures');
    const seasonal = snapshotOf(wiki, 'seasonal', TODAY, 'fixtures');
    expect(pvp.meta).toMatchObject({ mode: 'pvp', source: 'fixtures', fetchedAt: '2026-11-28T04:00:00Z' });
    expect(seasonal.meta.mode).toBe('seasonal');
    // The season's quests are only in the seasonal mode.
    expect(seasonal.tasks.length).toBeGreaterThan(pvp.tasks.length);
  });

  it('fails rather than publish an empty part', async () => {
    const wiki = await fixtureBundle(TODAY);
    expect(() => snapshotOf({ ...wiki, hideout: undefined, locations: [] }, 'pvp', TODAY, 'wiki')).toThrow(/the wiki gave no stations, maps for pvp/);
  });
});
