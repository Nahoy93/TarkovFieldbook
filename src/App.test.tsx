// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fixtureMapData, fixtureSnapshot } from '../scripts/data/fixtures.ts';
import type { GameData, GameMode, MapData } from './data/types.ts';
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
  // The snapshots the sample wiki pages give, built once per mode.
  const built = new Map<GameMode, Promise<GameData>>();
  let maps: Promise<MapData> | undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/maps.json')) {
        maps ??= fixtureMapData(TODAY);
        return new Response(JSON.stringify(await maps));
      }
      const mode = MODES.find((m) => url.includes(`/${m}.json`)) ?? 'pvp';
      if (!built.has(mode)) built.set(mode, fixtureSnapshot(mode, TODAY));
      return new Response(JSON.stringify(await built.get(mode)));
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

  it('shows keys, quest items and rewards on the quest card', async () => {
    act(() => useStore.getState().markTasks({ debut: 'done' }));
    act(() => useStore.getState().setLevel(5));
    render(<App />);
    const checking = await screen.findByRole('article', { name: 'Checking' });
    expect(within(checking).getByText('Machinery key')).toBeTruthy();
    expect(within(checking).getByText(/2\s100 XP/)).toBeTruthy();
    expect(within(checking).getByText('Find the Bronze pocket watch on Customs')).toBeTruthy();
    // A quest item is handed over, not collected: it stays off the item list.
    cleanup();
    window.location.hash = '#/items';
    render(<App />);
    await screen.findByRole('heading', { name: 'Föremål att samla', level: 2 });
    expect(screen.queryByText('Bronze pocket watch')).toBeNull();
  });

  it('shows what a Gunsmith weapon must have and the wiki’s example build', async () => {
    act(() => useStore.getState().setLevel(2));
    render(<App />);
    const gunsmith = await screen.findByRole('article', { name: 'Gunsmith - MP-133' });
    const weapon = within(gunsmith).getByRole('region', { name: 'Vapenkrav' });
    expect(within(weapon).getByText('MP-133 12ga pump-action shotgun')).toBeTruthy();
    for (const text of ['Hållbarhet 60', 'Ergonomi ≥ 45', 'Rekyl ≤ 850', 'Storlek ≤ 4 rutor', 'Magasin ≥ 5 skott', 'Valfri taktisk enhet (laser eller lampa)']) {
      expect(within(weapon).getByText(text)).toBeTruthy();
    }
    expect(within(weapon).getByText('MP-133/153 plastic pistol grip (Black)')).toBeTruthy();
    expect(within(weapon).getByText('Exempelbygge från wikin (2 delar)')).toBeTruthy();
    expect(within(weapon).getByText('Mechanic LL1 (Barter) · Jaeger LL2')).toBeTruthy();
    expect(within(weapon).getByRole('img', { name: 'Bild på bygget 1' })).toBeTruthy();
  });

  it('warns at the story choices that would close the chosen ending', async () => {
    window.location.hash = '#/story';
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Story', level: 2 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Savior/ }));
    expect(useStore.getState().profiles.pvp.story.goal).toBe('savior');

    const kerman = screen.getByRole('region', { name: 'Tar du emot Mr. Kermans erbjudande?' });
    expect(within(kerman).getByRole('alert').textContent).toContain('För Savior: välj ”Ta emot erbjudandet”');
    // The warnings beside the chapters list the choice too.
    expect(screen.getByRole('link', { name: 'The Ticket: Tar du emot Mr. Kermans erbjudande?' })).toBeTruthy();

    fireEvent.click(within(kerman).getByRole('button', { name: /^Tacka nej/ }));
    expect(useStore.getState().profiles.pvp.story.choices).toEqual({ kerman: 'refuse' });
    expect(within(kerman).getByRole('alert').textContent).toContain('Savior stängs av det här valet');
    expect(screen.getByText(/Savior går inte längre att nå med valen du markerat/)).toBeTruthy();
    // Only asked after accepting Kerman's offer.
    const dirt = screen.getByRole('region', { name: 'Går du med på att gräva fram smuts om TerraGroup åt Kerman?' });
    expect((within(dirt).getByRole('button', { name: /^Ja, leta bevis/ }) as HTMLButtonElement).disabled).toBe(true);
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

    act(() => useStore.getState().markTasks({ 'sanitary-standards-part-1': 'done' }));
    fireEvent.click(screen.getByRole('button', { name: /^Tillgängliga/ }));
    aquarius = await screen.findByRole('article', { name: 'Operation Aquarius - Part 1' });
    expect(within(aquarius).getByText('Klarade LL1-quests hos Therapist: 2 av 2').className).toBe('chip ok');
  });

  it('uses what the wiki says for PvE, with progress of its own', async () => {
    const pickMode = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Spelläge' })).getByRole('button', { name }));
    act(() => {
      useStore.getState().setMode('pve');
      useStore.getState().setLevel(8);
      useStore.getState().markTasks({ debut: 'done', 'shootout-picnic': 'done' });
    });
    render(<App />);
    // Friend from the West needs level 8 in PvE and level 10 in PvP.
    const friend = await screen.findByRole('article', { name: 'Friend from the West - Part 1' });
    expect(within(friend).getAllByText('Nivå 8').length).toBeGreaterThan(0);
    expect(screen.getByText('Inga event pågår i PvE just nu, enligt wikin.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Escape from Tarkov Wiki' })).toBeTruthy();

    pickMode('PvP');
    expect(await screen.findByRole('article', { name: 'Debut' })).toBeTruthy();
    act(() => {
      useStore.getState().setLevel(8);
      useStore.getState().markTasks({ debut: 'done', 'shootout-picnic': 'done' });
    });
    expect(screen.queryByRole('article', { name: 'Friend from the West - Part 1' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Låsta/ }));
    expect(within(card('Friend from the West - Part 1')).getAllByText('Nivå 10').length).toBeGreaterThan(0);
    expect(useStore.getState().profiles.pve.level).toBe(8);
  });

  it('has a seasonal mode with its own progress, the running events and the season’s quests from the wiki', async () => {
    act(() => useStore.getState().setFaction('usec'));
    render(<App />);
    expect(await screen.findByText('Inga event pågår i PvP just nu, enligt wikin.')).toBeTruthy();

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
    // Reputation is not tracked, so it does not lock the quest.
    expect(within(guests).getByText('Prapor rykte >= 0,2').className).toBe('chip un');
    expect(screen.queryByRole('article', { name: 'Debut' })).toBeNull();

    fireEvent.click(within(guests).getByRole('button', { name: 'Markera klar' }));
    expect(useStore.getState().profiles.seasonal.tasks).toEqual({ 'uninvited-guests-part-1': 'done' });
    expect(useStore.getState().profiles.pvp.tasks).toEqual({});
  });

  it('groups all running events and marks what it cannot check', async () => {
    act(() => useStore.getState().setMode('seasonal'));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Alla event/ }));
    expect(screen.getByRole('region', { name: 'Season 1: KORD BREACH' })).toBeTruthy();

    // Keep Them in Line needs a quest of an event that is not running, so it may or may not be open.
    fireEvent.click(screen.getByRole('button', { name: /^Kanske/ }));
    const goons = screen.getByRole('region', { name: 'The Goons and Black Division Conflict' });
    const keep = within(goons).getByRole('article', { name: 'Keep Them in Line' });
    expect(within(keep).getByText('Saving the Mole (klar)').className).toBe('chip un');
    expect(within(keep).getByText('Låser upp köp: Ophthalmoscope (Mechanic LL2)')).toBeTruthy();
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

  it('shows the chosen map and what the wiki says about it', async () => {
    window.location.hash = '#/map';
    render(<App />);
    await screen.findByRole('heading', { name: 'Kartor', level: 2 });
    // The first map until another is chosen.
    expect(screen.getByRole('link', { name: /^Customs/ }).getAttribute('aria-current')).toBe('page');
    const customs = cardOf('Customs');
    expect(within(customs).getByText(/^An industrial area next to the factory/)).toBeTruthy();
    expect(within(customs).getByText('PMC 3 · Scav 1 · Delade 2')).toBeTruthy();
    expect(within(customs).getByText('Factory, Interchange')).toBeTruthy();
    expect(within(customs).getByText('Reshala, Partisan')).toBeTruthy();
    expect(within(customs).getByText('2 nycklar, 1 används i quests')).toBeTruthy();
    expect(within(customs).getByText('2 låsta dörrar · 1 gömmor')).toBeTruthy();
    expect(within(customs).getByRole('img', { name: '3D Map över Customs' })).toBeTruthy();
    expect(within(customs).getByRole('link', { name: 'Interaktiv karta (wikin)' }).getAttribute('href')).toBe(
      'https://escapefromtarkov.fandom.com/wiki/Map:Customs',
    );

    // The full list says which extracts are not always open, what they cost and which work once.
    fireEvent.click(within(customs).getByText('Alla uttag och transiter (8)'));
    const dorms = within(customs).getByRole('link', { name: 'Dorms V-Ex' }).closest('li') as HTMLElement;
    expect(within(dorms).getByText('inte alltid öppet · kan användas en gång')).toBeTruthy();
    expect(within(dorms).getByText('5000 Roubles per player; Maximum of 4 players')).toBeTruthy();
    fireEvent.click(within(customs).getByText('Alla nycklar (2)'));
    expect(within(customs).getByText('Machinery key').closest('li')?.textContent).toBe('Machinery keyquest');

    act(() => {
      window.location.hash = '#/map/woods';
    });
    expect(await screen.findByRole('heading', { name: 'Om Woods' })).toBeTruthy();
    expect(within(cardOf('Woods')).queryByRole('img')).toBeNull();
    expect(screen.getByText('Wikin har ingen interaktiv karta över Woods.')).toBeTruthy();
  });

  it('shows the active quests on a map with their places and the pictures of their guides', async () => {
    act(() => {
      useStore.getState().setLevel(2);
      useStore.getState().markTasks({ debut: 'done' });
    });
    window.location.hash = '#/map/customs';
    render(<App />);
    const list = (await screen.findByRole('heading', { name: '1 aktiv quest här' })).closest('section') as HTMLElement;
    expect(screen.getByText(/^Inför raid på Customs:/).closest('p')?.textContent).toBe('Inför raid på Customs: 1 aktiv quest · ta med Machinery key');
    // The wiki's markers and the quest's pin on the map, by layer.
    await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Checking: Tanker Truck"]')).toBeTruthy());
    expect(document.querySelector('.leaflet-marker-icon[title="ZB-1011"]')).toBeTruthy();
    expect(document.querySelector('.leaflet-marker-icon[title="Dorm Room 114"]')).toBeNull();
    const layers = screen.getByRole('heading', { name: 'Lager' }).closest('section') as HTMLElement;
    expect(within(layers).getByRole('checkbox', { name: /Questplatser/ })).toHaveProperty('checked', true);
    fireEvent.click(within(layers).getByRole('checkbox', { name: /Låsta dörrar/ }));
    expect(document.querySelector('.leaflet-marker-icon[title="Dorm Room 114"]')).toBeTruthy();

    // The place its guide picture marks has a pin too.
    expect(document.querySelector('.leaflet-marker-icon[title="Checking: Truck location marked on map"]')).toBeTruthy();

    fireEvent.click(within(list).getByRole('button', { name: /^Checking/ }));
    const detail = screen.getByRole('region', { name: 'Checking' });
    expect(within(detail).getByText('Quest · Prapor · nivå 2')).toBeTruthy();
    const places = within(detail).getByRole('heading', { name: 'På kartan' }).closest('div') as HTMLElement;
    expect(within(places).getByRole('button', { name: 'Tanker Truck' }).closest('li')?.textContent).toBe('Tanker Truckdörr som nyckeln öppnar');
    expect(within(places).getByRole('button', { name: 'Truck location marked on map' }).closest('li')?.textContent).toBe(
      'Truck location marked on mapmarkerad i guidens bild',
    );
    // The marked area is drawn around it.
    expect(document.querySelector('path.mzone')).toBeTruthy();
    expect(within(detail).getByText('Ta med:').textContent).toBe('Ta med: Machinery key');
    const gallery = within(detail).getByRole('heading', { name: 'Bilder från wikin (2)' }).closest('div') as HTMLElement;
    expect(within(gallery).getByText('Truck location marked on map')).toBeTruthy();
    expect(within(gallery).getByText('The watch in the locked truck')).toBeTruthy();

    // A picture opens large, Escape closes it; the marked place opens its picture too.
    fireEvent.click(within(gallery).getByRole('button', { name: 'Truck location marked on map' }));
    const dialog = screen.getByRole('dialog', { name: 'Truck location marked on map' });
    expect(within(dialog).getByRole('img').getAttribute('src')).toMatch(/Checking_Map\.png\/revision\/latest\/scale-to-width-down\/1600$/);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(within(places).getByRole('button', { name: 'Visa bilden: Truck location marked on map' }));
    expect(screen.getByRole('dialog', { name: 'Truck location marked on map' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });

    // A marker of the wiki tells what it is.
    fireEvent.click(document.querySelector('.leaflet-marker-icon[title="ZB-1011"]') as HTMLElement);
    const exit = screen.getByRole('region', { name: 'ZB-1011' });
    expect(within(exit).getByText('Uttag för PMC')).toBeTruthy();
    expect(within(exit).getByRole('img', { name: 'ZB-1011' })).toBeTruthy();
    fireEvent.click(within(exit).getByRole('button', { name: 'Stäng' }));
    expect(screen.queryByRole('region', { name: 'ZB-1011' })).toBeNull();
  });

  it('lists the quests that may be open on a map below the active ones', async () => {
    act(() => useStore.getState().setMode('seasonal'));
    window.location.hash = '#/map/woods';
    render(<App />);
    // Keep Them in Line waits for a quest the season does not have, so it may be open.
    const list = (await screen.findByRole('heading', { name: '0 aktiva quests här' })).closest('section') as HTMLElement;
    expect(within(list).getByText('Inga aktiva quests på Woods just nu.')).toBeTruthy();
    expect(within(list).getByRole('heading', { name: '1 kanske aktiv' })).toBeTruthy();
    expect(within(list).getByRole('button', { name: /^Keep Them in Line/ })).toBeTruthy();
  });

  it('names the wiki as the source of the data', async () => {
    window.location.hash = '#/settings';
    render(<App />);
    expect(await screen.findByText(/^Källa: Exempeldata \(inte riktig speldata\)/)).toBeTruthy();
    expect(screen.getByText('14 quests, 7 handlare, 4 hideout-stationer, 3 kartor')).toBeTruthy();
    expect(screen.queryByText(/tarkov\.dev/)).toBeNull();
    expect(screen.getByText('Exempeldata: den riktiga speldatan hämtas från Escape from Tarkov Wiki när sidan byggs.')).toBeTruthy();
  });
});
