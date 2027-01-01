// @vitest-environment jsdom
/**
 * A dry run for a patch like 1.4.0, with a new map (End of the Line) and a new boss (Povodyr), and for
 * the next season: the sample wiki pages with such pages added. The data step has to build them and
 * warn about what needs work by hand, and the app has to show them without failing.
 */
import { act, cleanup, configure, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import wikiPages from '../fixtures/wiki/pages.ts';
import { buildMapData } from '../scripts/data/build-maps.ts';
import { buildSnapshot } from '../scripts/data/build.ts';
import { patchWarnings } from '../scripts/data/checks.ts';
import { FIXTURE_GUIDE_PLACES } from '../scripts/data/fixtures.ts';
import { buildGameIds } from '../scripts/data/game-ids.ts';
import { parseStoreText, storeGet } from '../scripts/data/wiki-store.ts';
import { fetchWiki, type WikiBundle } from '../scripts/data/wiki.ts';
import App from './App.tsx';
import type { GameData, GameMode, MapData } from './data/types.ts';
import { setupI18n } from './i18n/index.ts';
import { useUI } from './app/ui.tsx';
import { MODES } from './state/profile.ts';
import { useStore } from './state/store.ts';

/** What the wiki could look like after the patch: a map without an interactive map yet, its quests, and a place with no page. */
const PATCH = String.raw`
@page End of the Line
@categories Locations
{{Infobox location
|enemies            =[[Scavs]], [[Povodyr]]
|players            =8-12
|duration           =40 minutes
}}
==Extractions==
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Extraction
!Name
!Faction
|-
![[File:Depot Gate.png|240px]]
! style="text-align: left;" |Depot Gate
|All
|}

==Bosses==
{| class="wikitable sortable"
!Name
!Image
!Location
|-
|[[Povodyr]]
![[File:Povodyr Portrait.png|frameless|140px|link=Povodyr]]
|The engine shed
|}

==Maps==
===Ingame Map===
[[File:End of the Line Ingame Map.png|800px|link={{filepath:End of the Line Ingame Map.png}}]]

@page Last Stop
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[End of the Line]]
|LL requirement  =1
|previous        =
}}
==Objectives==
* Eliminate 3 [[Scavs]] on [[End of the Line]]
* Hand over 2 found in raid items from the Tools category

==Rewards==
* +3,000 [[EXP]]

@page Signal Box
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Rail Yard]]
|previous        =
}}
==Objectives==
* Find the signal box on [[Rail Yard]]

@page UNTAR Patrol
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Woods]]
|previous        =
}}
==Objectives==
* Eliminate 5 [[Scavs]] on [[Woods]]
`;

/** The next season, once the wiki says when it runs and what it has. */
const SEASON_2 = String.raw`'''{{PAGENAME}}''' started on December 22, 2026 and ends on April 30, 2027.

==Seasonal Quests==
* [[UNTAR Patrol]]`;

const pages = (season: boolean) =>
  `${season ? wikiPages.replace(/'''\{\{PAGENAME\}\}''' is the upcoming second season[\s\S]*?\* To be announced/, SEASON_2) : wikiPages}\n${PATCH}`;
const wiki = (today: string, season = true): Promise<WikiBundle> => fetchWiki({ get: storeGet(parseStoreText(pages(season))), pause: async () => {}, today });

/** After the patch, the season running. */
const TODAY = '2026-12-28';

describe('the data step after a patch', () => {
  it('builds the new map and its quests, and warns about what needs work by hand', async () => {
    const bundle = await wiki(TODAY);
    const snapshots = new Map(MODES.map((mode) => [mode, buildSnapshot(bundle, mode, TODAY)]));
    const pvp = snapshots.get('pvp') as GameData;
    const maps = buildMapData(bundle, 'wiki', FIXTURE_GUIDE_PLACES);

    // The map is there with its boss, but without an interactive map.
    expect(pvp.maps.find((m) => m.id === 'end-of-the-line')).toMatchObject({ name: 'End of the Line', bosses: [{ name: 'Povodyr', location: 'The engine shed' }] });
    expect(maps.plans.map((p) => p.mapId)).not.toContain('end-of-the-line');
    expect(pvp.tasks.find((t) => t.id === 'last-stop')).toMatchObject({ mapId: 'end-of-the-line', objectives: [{ mapIds: ['end-of-the-line'] }, { itemText: 'Hand over 2 found in raid items from the Tools category', count: 2, foundInRaid: true }] });
    // A place with no page is no map: the quest has none.
    expect(pvp.tasks.find((t) => t.id === 'signal-box')?.mapId).toBeNull();
    // The seasonal mode has the new season and its quest.
    expect(snapshots.get('seasonal')?.events?.find((e) => e.kind === 'season')).toMatchObject({ name: 'Season 2: UNTAR Control', taskIds: ['untar-patrol'] });

    const published = { pvp: buildSnapshot(await fixtureWiki(), 'pvp', TODAY) };
    expect(patchWarnings(bundle, snapshots, maps, published).map(([title, text]) => `${title}: ${text}`)).toEqual([
      expect.stringMatching(/^Quests on places that are no map: .*Rail Yard \(Signal Box\)/),
      // It names the way out that needs no wiki: a map made by hand from the page's picture.
      expect.stringMatching(/^Maps without an interactive map: Woods, Factory, End of the Line: .* or a map is made by hand \(scripts\/data\/hand-maps\.json\)\.$/),
      expect.stringMatching(/^New maps: End of the Line: /),
    ]);

    // The new quests have no game id until tarkov.dev has them.
    const { missing } = await buildGameIds({ quests: pvp.tasks, table: {}, wiki: bundle, tasks: [], fetchedAt: TODAY, log: () => {}, warn: () => {} });
    expect(missing.map((q) => q.id)).toEqual(expect.arrayContaining(['last-stop', 'signal-box']));
  });

  it('warns when no season runs', async () => {
    const between = '2026-12-14';
    const bundle = await wiki(between, false);
    const snapshots = new Map<GameMode, GameData>([['seasonal', buildSnapshot(bundle, 'seasonal', between)]]);
    expect(patchWarnings(bundle, snapshots).map(([title]) => title)).toContain('No season runs');
  });
});

const fixtureWiki = () => fetchWiki({ get: storeGet(parseStoreText(wikiPages)), pause: async () => {}, today: TODAY });

describe('the app after a patch', () => {
  beforeAll(async () => {
    configure({ asyncUtilTimeout: 3000 });
    await Promise.all([import('./overlays/SettingsSheet.tsx'), import('./pages/LMap.tsx')]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
    setupI18n('en');
    const bundle = await wiki(TODAY);
    const built = new Map(MODES.map((mode) => [mode, buildSnapshot(bundle, mode, TODAY)]));
    const maps: MapData = buildMapData(bundle, 'wiki', FIXTURE_GUIDE_PLACES);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/maps.json')) return new Response(JSON.stringify(maps));
        if (url.includes('/game-ids.json')) return new Response('', { status: 404 });
        return new Response(JSON.stringify(built.get(MODES.find((m) => url.includes(`/${m}.json`)) ?? 'pvp')));
      }),
    );
    act(() => {
      useStore.getState().setLang('en');
      useStore.getState().setOnboarded(true);
    });
  });

  afterEach(() => {
    cleanup();
    window.location.hash = '';
    useUI.setState({ sheet: false });
  });

  it("shows the wiki's picture of the new map where the interactive map would be, and opens it large", async () => {
    window.location.hash = '#/map/end-of-the-line';
    render(<App />);
    const note = await screen.findByText('The wiki has no interactive map of End of the Line yet. This is its picture “Ingame Map”, without markers.');
    const view = note.closest('figure') as HTMLElement;
    // A copy wide enough to read the plan's labels, not the thumbnail of the panel.
    expect(within(view).getByRole('img', { name: 'Ingame Map of End of the Line' }).getAttribute('src')).toMatch(
      /\/End_of_the_Line_Ingame_Map\.png\/revision\/latest\/scale-to-width-down\/1600$/,
    );
    fireEvent.click(within(view).getByRole('button', { name: 'Ingame Map of End of the Line' }));
    const large = screen.getByRole('dialog', { name: 'Ingame Map' });
    expect(within(large).getByRole('img').getAttribute('src')).toMatch(/\/End_of_the_Line_Ingame_Map\.png\/revision\/latest$/);
    act(() => useUI.setState({ lightbox: null }));
  });

  it('shows the new map without an interactive map, its boss and its quest', async () => {
    const errors = vi.spyOn(console, 'error');
    window.location.hash = '#/map/end-of-the-line';
    render(<App />);
    // Without an interactive map the panel opens on what the wiki says about the map, boss included.
    const panel = await screen.findByRole('region', { name: 'Quests on End of the Line' });
    expect(within(panel).getByRole('tab', { name: 'About', selected: true })).toBeTruthy();
    expect(within(panel).getAllByText(/Povodyr/).length).toBeGreaterThan(0);
    fireEvent.click(within(panel).getByRole('tab', { name: /^Quests/ }));
    expect(within(panel).getByText('Last Stop')).toBeTruthy();
    cleanup();

    window.location.hash = '#/quests/last-stop';
    render(<App />);
    expect(await screen.findByRole('complementary', { name: 'Last Stop' })).toBeTruthy();
    cleanup();

    for (const page of ['#/', '#/items']) {
      window.location.hash = page;
      render(<App />);
      expect(await screen.findByRole('heading', { level: 2 })).toBeTruthy();
      cleanup();
    }
    window.location.hash = '#/hideout';
    render(<App />);
    expect((await screen.findAllByRole('link', { name: /Level \d+ of \d+/ })).length).toBeGreaterThan(0);
    cleanup();
    expect(errors).not.toHaveBeenCalled();
  });
});
