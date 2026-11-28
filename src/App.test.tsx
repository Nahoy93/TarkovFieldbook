// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fixtureData, fixtureSnapshot } from '../scripts/data/fixtures.ts';
import App from './App.tsx';
import { setupI18n } from './i18n/index.ts';
import { MODES } from './state/profile.ts';
import { useStore } from './state/store.ts';

const TODAY = '2026-11-28';

beforeAll(() => {
  // Event dates count from today: the sample season ends on 7 December.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  setupI18n('sv');
  useStore.getState().setLang('sv');
  // PvP and Season come with the sample wiki applied, PvE without it, as when the wiki cannot be read.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const mode = MODES.find((m) => url.includes(`/${m}.json`)) ?? 'pvp';
      const data = mode === 'pve' ? fixtureData(mode) : await fixtureSnapshot(mode, TODAY);
      return new Response(JSON.stringify(data));
    }),
  );
});

afterAll(() => {
  vi.useRealTimers();
});

afterEach(() => {
  cleanup();
  window.location.hash = '';
  act(() => {
    for (const mode of MODES) useStore.getState().resetProfile(mode);
    useStore.getState().setMode('pvp');
    useStore.getState().setLang('sv');
  });
});

const card = (name: string) => screen.getByRole('article', { name });
/** A hideout station or map card, found by its heading. */
const cardOf = (heading: string) => screen.getByRole('heading', { name: heading, level: 3 }).closest('article') as HTMLElement;
const cells = (scope: HTMLElement) => within(scope).getAllByRole('cell').map((cell) => cell.textContent);

describe('App', () => {
  it('shows available quests and unlocks the next one when a quest is marked done', async () => {
    render(<App />);
    expect(await screen.findByRole('article', { name: 'Debut' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Checking' })).toBeNull();

    act(() => useStore.getState().setLevel(2));
    fireEvent.click(within(card('Debut')).getByRole('button', { name: 'Markera klar' }));

    expect(await screen.findByRole('article', { name: 'Checking' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Debut' })).toBeNull();
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done' });
    expect(useStore.getState().profiles.pve.tasks).toEqual({});
  });

  it('shows keys and rewards on the quest card', async () => {
    act(() => useStore.getState().markTasks({ debut: 'done' }));
    act(() => useStore.getState().setLevel(5));
    render(<App />);
    const checking = await screen.findByRole('article', { name: 'Checking' });
    expect(within(checking).getByText('Machinery key')).toBeTruthy();
    expect(within(checking).getByText(/2\s100 XP/)).toBeTruthy();
  });

  it('switches language and counts hideout items', async () => {
    window.location.hash = '#/hideout';
    act(() => useStore.getState().setLang('en'));
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Hideout', level: 2 })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Items' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Next level/ }).textContent).toContain('items left to find');
  });

  it('unlocks quests by trader level and by completed quests of the trader’s tier', async () => {
    act(() => {
      useStore.getState().setFaction('usec');
      useStore.getState().setLevel(12);
      useStore.getState().markTasks({ shortage: 'done' });
    });
    render(<App />);
    expect(await screen.findByRole('article', { name: 'Sanitary Standards - Part 1' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Textile - Part 1' })).toBeNull();

    fireEvent.click(within(screen.getByRole('group', { name: 'Lojalitetsnivå hos Ragman' })).getByRole('button', { name: '2' }));
    expect(await screen.findByRole('article', { name: 'Textile - Part 1' })).toBeTruthy();
    expect(useStore.getState().profiles.pvp.traders).toEqual({ ragman: 2 });

    // Operation Aquarius waits for two completed LL1 quests at Therapist (per the wiki); Shortage is one.
    expect(screen.queryByRole('article', { name: 'Operation Aquarius - Part 1' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Låsta/ }));
    let aquarius = await screen.findByRole('article', { name: 'Operation Aquarius - Part 1' });
    expect(within(aquarius).getByText('Klarade LL1-quests hos Therapist: 1 av 2').className).toBe('chip no');

    act(() => useStore.getState().markTasks({ 'sanitary-standards-1': 'done' }));
    fireEvent.click(screen.getByRole('button', { name: /^Tillgängliga/ }));
    aquarius = await screen.findByRole('article', { name: 'Operation Aquarius - Part 1' });
    expect(within(aquarius).getByText('Klarade LL1-quests hos Therapist: 2 av 2').className).toBe('chip ok');
  });

  it('lists quests that wait for something it cannot check as maybe (PvE without the wiki)', async () => {
    act(() => {
      useStore.getState().setMode('pve');
      useStore.getState().setFaction('usec');
      useStore.getState().setLevel(12);
      useStore.getState().markTasks({ shortage: 'done' });
    });
    render(<App />);
    expect(await screen.findByRole('article', { name: 'Sanitary Standards - Part 1' })).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Operation Aquarius - Part 1' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Visa dem' }));
    const aquarius = await screen.findByRole('article', { name: 'Operation Aquarius - Part 1' });
    expect(within(aquarius).getByText('Kanske tillgänglig')).toBeTruthy();
    expect(within(aquarius).getByText('Fler klarade uppdrag hos Therapist')).toBeTruthy();
    // Events come from the wiki, so without it there is no event filter, and only tarkov.dev is credited.
    expect(screen.queryByRole('heading', { name: 'Event' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Escape from Tarkov Wiki' })).toBeNull();
  });

  it('has a seasonal mode with its own progress, the running events and the season’s quests from the wiki', async () => {
    act(() => useStore.getState().setFaction('usec'));
    render(<App />);
    expect(await screen.findByText('Inga event pågår i PvP just nu, enligt wikin.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Escape from Tarkov Wiki' })).toBeTruthy();

    fireEvent.click(within(screen.getByRole('group', { name: 'Spelläge' })).getByRole('button', { name: 'Säsong' }));
    const events = await screen.findByRole('group', { name: 'Event' });
    // Counts of available quests at level 1: Keep Them in Line is only maybe (see below).
    expect(within(events).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Alla quests3',
      'Alla event1',
      'EThe Goons and Black Division Conflict0',
      'SSeason 1: KORD BREACH1',
    ]);

    fireEvent.click(within(events).getByRole('button', { name: /Season 1: KORD BREACH/ }));
    const season = screen.getByRole('region', { name: 'Season 1: KORD BREACH' });
    expect(within(season).getByText('9 dagar kvar')).toBeTruthy();
    expect(within(season).getByText(/^3 aug\..*7 dec\. 2026$/)).toBeTruthy();
    expect(within(season).getByText('No Insurance')).toBeTruthy();
    expect(within(season).getByText('3 quests · 2 dolda av filtren')).toBeTruthy();
    const guests = within(season).getByRole('article', { name: 'Uninvited Guests - Part 1' });
    expect(within(guests).getByText('Från wikin')).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Debut' })).toBeNull();

    fireEvent.click(within(guests).getByRole('button', { name: 'Markera klar' }));
    expect(useStore.getState().profiles.seasonal.tasks).toEqual({ 'wiki-uninvited-guests-part-1': 'done' });
    expect(useStore.getState().profiles.pvp.tasks).toEqual({});
  });

  it('groups all running events and marks what it cannot check', async () => {
    act(() => useStore.getState().setMode('seasonal'));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Alla event/ }));
    expect(screen.getByRole('region', { name: 'Season 1: KORD BREACH' })).toBeTruthy();

    // Keep Them in Line needs a quest that is only named on the wiki, so it may or may not be open.
    fireEvent.click(screen.getByRole('button', { name: /^Kanske/ }));
    const goons = screen.getByRole('region', { name: 'The Goons and Black Division Conflict' });
    const keep = within(goons).getByRole('article', { name: 'Keep Them in Line' });
    expect(within(keep).getByText('Saving the Mole (klar)').className).toBe('chip un');
    expect(within(keep).getByText('Unlocks purchase of Ophthalmoscope at Mechanic LL2')).toBeTruthy();
    expect(within(goons).getByText(/Knight, Big Pipe, and Birdeye/)).toBeTruthy();

    // The seasonal mode changes quests and the hideout.
    fireEvent.click(screen.getByRole('button', { name: /^Alla quests/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Alla \d+$/ }));
    expect(within(card('Delivery from the Past')).getByText('The secure folder does not need to be found in raid.')).toBeTruthy();
    cleanup();

    window.location.hash = '#/hideout';
    render(<App />);
    expect(await screen.findByText('Säsongsläget: inga föremål till hideouten behöver vara hittade i raid.')).toBeTruthy();
  });

  it('shows where the wiki says otherwise, and what it left out', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Alla \d+$/ }));
    const depot = card('BP Depot');
    expect(within(depot).getByText('Wikin säger annat (1)')).toBeTruthy();
    expect(within(depot).getByRole('rowheader').textContent).toBe('Nivå');
    expect(cells(depot)).toEqual(['7', '6']);
    cleanup();

    act(() => useStore.getState().setStationLevel('workbench', 1));
    window.location.hash = '#/hideout';
    render(<App />);
    await screen.findByRole('heading', { name: 'Hideout', level: 2 });
    expect(within(cardOf('Workbench')).getByRole('rowheader').textContent).toBe('Byggtid');
    expect(cells(cardOf('Workbench'))).toEqual(['6 h', '5 h']);
    expect(within(cardOf('Workbench')).queryByText('Listorna visar bara det som skiljer.')).toBeNull();
    cleanup();

    window.location.hash = '#/map';
    render(<App />);
    await screen.findByRole('heading', { name: 'Kartor', level: 2 });
    expect(within(cardOf('Woods')).getByRole('rowheader').textContent).toBe('PMC-uttag');
    expect(cells(cardOf('Woods'))).toEqual(['Bridge V-Ex', '–']);
    expect(within(cardOf('Woods')).getByText('Listorna visar bara det som skiljer.')).toBeTruthy();
    expect(within(cardOf('Customs')).queryByText(/Wikin säger annat/)).toBeNull();
    cleanup();

    window.location.hash = '#/settings';
    render(<App />);
    expect(await screen.findByText('14 quests finns på wikin')).toBeTruthy();
    expect(screen.getByText('1 quest är borttaget ur spelet och visas inte')).toBeTruthy();
    expect(screen.getByText('Sanitary Standards - Part 2')).toBeTruthy();
    expect(screen.getByText(/quests 1, kartor 1, hideout-nivåer 2/)).toBeTruthy();
  });
});
