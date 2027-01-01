// @vitest-environment jsdom
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FIXTURE_GAME_TASKS, fixtureGameIds, fixtureItemData, fixtureMapData, fixtureSnapshot } from '../scripts/data/fixtures.ts';
import App from './App.tsx';
import { applyLiveEvent } from './app/live.ts';
import { ADDON, resetKeyer } from './app/morseKey.ts';
import { loadBundle } from './app/model.ts';
import { useHideoutFilter } from './app/filters.ts';
import { useNews } from './app/news.ts';
import { usePwa } from './app/pwa.ts';
import { stopShots, useShots } from './app/shots.ts';
import { useUI } from './app/ui.tsx';
import { useUpdates } from './app/updates.ts';
import { STORY_PATCH } from './data/story.ts';
import type { GameData, GameMode, ItemData, MapData } from './data/types.ts';
import { setupI18n } from './i18n/index.ts';
import { useQuestFilters } from './app/filters.ts';
import legacyIds from './state/legacy-ids.json';
import { emptyProfile, MODES } from './state/profile.ts';
import { useStore } from './state/store.ts';
import { setSyncServer } from './sync/api.ts';
import { useChat, useChatPrefs } from './sync/chatState.ts';
import { newKey, randomText, seal } from './sync/crypto.ts';
import { forFriends, type FriendPayload, type SharedPosition } from './sync/merge.ts';
import { spotOf } from './sync/spot.ts';
import { emptySync, useSync } from './sync/state.ts';
import { fakeServer } from './sync/testing.ts';

const TODAY = '2026-11-28';

beforeAll(async () => {
  // The parts the app loads when first needed, loaded first so that a busy machine does not time them out.
  configure({ asyncUtilTimeout: 3000 });
  await Promise.all([
    import('./overlays/Onboarding.tsx'),
    import('./overlays/Palette.tsx'),
    import('./overlays/SettingsSheet.tsx'),
    import('./overlays/LinkDialog.tsx'),
    import('./sync/engine.ts'),
    import('./pages/LMap.tsx'),
    import('./pages/Story.tsx'),
  ]);
  // Event dates count from today: the sample season ends on 7 December.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  setupI18n('sv');
  useStore.getState().setLang('sv');
  useStore.getState().setOnboarded(true);
  // The snapshots the sample wiki pages give, built once per mode.
  const built = new Map<GameMode, Promise<GameData>>();
  let maps: Promise<MapData> | undefined;
  let items: Promise<ItemData> | undefined;
  let gameIds: Promise<unknown> | undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/maps.json')) {
        maps ??= fixtureMapData(TODAY);
        return new Response(JSON.stringify(await maps));
      }
      if (url.includes('/items.json')) {
        items ??= fixtureItemData(TODAY);
        return new Response(JSON.stringify(await items));
      }
      if (url.includes('/game-ids.json')) {
        gameIds ??= fixtureGameIds(TODAY, legacyIds.tasks);
        return new Response(JSON.stringify(await gameIds));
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
    const s = useStore.getState();
    for (const mode of MODES) s.resetProfile(mode);
    s.setMode('pvp');
    s.setLang('sv');
    s.setOnboarded(true);
    useUI.setState({ palette: false, sheet: false, tour: false, keys: false, lightbox: null, raid: false, focus: null, toasts: [] });
    useQuestFilters.setState({ q: '', show: 'todo', trader: null, mapId: '', kappa: false, lk: false, sort: 'trader', event: null });
  });
});

/** The quest list (the column beside the details). */
const questList = () => within(document.querySelector('.listcol') as HTMLElement);
/** A quest's link in the list, by its name (the details can link to the same quest). */
const questLink = (name: string) => questList().getByRole('link', { name });
const findQuestLink = (name: string) => questList().findByRole('link', { name });
const noQuestLink = (name: string) => questList().queryByRole('link', { name });
/** A quest's row in the list: its box and its link. */
const row = (name: string) => questLink(name).closest('li') as HTMLElement;
/** The chosen quest's details beside the list. */
const details = (name: string) => screen.findByRole('complementary', { name });
/** The quests the list shows, in order. */
const listed = () => [...document.querySelectorAll('.listcol .qlink')].map((a) => a.textContent);
/** The undo toasts (steppers' outputs are status regions too). */
const toasts = () => document.querySelector('.toasts') as HTMLElement;
const show = (name: RegExp) => fireEvent.click(within(screen.getByRole('group', { name: 'Visa' })).getByRole('button', { name }));
/**
 * Renders the app at an address. The data arrives outside React's act scope; waiting for it inside
 * act means that the render that shows it has run its effects (the keyboard shortcuts, the stores'
 * listeners) before the test goes on, however busy the machine is.
 */
const open = async (hash: string) => {
  window.location.hash = hash;
  const view = render(<App />);
  await act(() => loadBundle(useStore.getState().settings.mode));
  return view;
};

describe('quests', () => {
  it('opens the next quest when one is marked done, and the toast undoes it', async () => {
    act(() => useStore.getState().setLevel(2));
    await open('#/quests');
    expect(await findQuestLink('Debut')).toBeTruthy();
    expect(noQuestLink('Checking')).toBeNull();

    fireEvent.click(within(row('Debut')).getByRole('checkbox', { name: 'Markera Debut som klar' }));
    expect(await findQuestLink('Checking')).toBeTruthy();
    expect(noQuestLink('Debut')).toBeNull();
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done' });
    expect(useStore.getState().profiles.pve.tasks).toEqual({});

    const toast = toasts();
    expect(within(toast).getByText('Klar: Debut')).toBeTruthy();
    expect(within(toast).getByText('Nu öppen: Checking')).toBeTruthy();
    fireEvent.click(within(toast).getByRole('button', { name: 'Ångra' }));
    expect(await findQuestLink('Debut')).toBeTruthy();
    expect(useStore.getState().profiles.pvp.tasks).toEqual({});
  });

  it('shows the objectives, what to bring and the rewards of the chosen quest', async () => {
    act(() => {
      useStore.getState().markTasks({ debut: 'done' });
      useStore.getState().setLevel(5);
    });
    await open('#/quests');
    fireEvent.click(await findQuestLink('Checking'));
    const checking = await details('Checking');
    expect(window.location.hash).toBe('#/quests/checking');
    expect(within(checking).getByText('Find the Bronze pocket watch on Customs')).toBeTruthy();
    expect(within(checking).getByText('Machinery key').closest('.bringitem')?.textContent).toContain('Nyckel · Customs');
    expect(within(within(checking).getByRole('region', { name: 'Belöningar' })).getByText(/^2\s100$/)).toBeTruthy();

    // Ticking an objective is saved with the progress.
    fireEvent.click(within(checking).getAllByRole('checkbox', { name: 'Bocka av målet' })[0]);
    expect(Object.values(useStore.getState().profiles.pvp.objectives)).toEqual([true]);

    // A quest item is handed over, not collected: it stays off the item list.
    expect(within(checking).getAllByText('Bronze pocket watch').length).toBeGreaterThan(0);
    cleanup();
    await open('#/items');
    await screen.findByRole('heading', { level: 2, name: /kvar att samla$/ });
    fireEvent.click(screen.getByRole('button', { name: 'Allt kvar' }));
    expect(screen.queryByText('Bronze pocket watch')).toBeNull();
  });

  it('marks a locked quest done with everything before it', async () => {
    await open('#/quests/checking');
    const checking = await details('Checking');
    expect(within(checking).getByText('Efter Debut')).toBeTruthy();
    fireEvent.click(within(checking).getByRole('button', { name: 'Jag har redan gjort den' }));
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done', checking: 'done' });
    expect(within(toasts()).getByText('2 quests markerade som klara')).toBeTruthy();
  });

  it('shows what a Gunsmith weapon must have and the wiki’s example build', async () => {
    act(() => useStore.getState().setLevel(2));
    await open('#/quests/gunsmith-mp-133');
    const gunsmith = await details('Gunsmith - MP-133');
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

  it('unlocks quests by trader level and by completed quests of the trader’s tier', async () => {
    act(() => {
      useStore.getState().setFaction('usec');
      useStore.getState().setLevel(12);
      useStore.getState().markTasks({ shortage: 'done' });
    });
    await open('#/quests');
    expect(await findQuestLink('Sanitary Standards - Part 1')).toBeTruthy();
    expect(noQuestLink('Textile - Part 1')).toBeNull();

    show(/^Låsta/);
    expect(row('Textile - Part 1').textContent).toContain('Ragman LL2');
    fireEvent.click(screen.getByRole('button', { name: 'En till: Lojalitetsnivå hos Ragman' }));
    expect(useStore.getState().profiles.pvp.traders).toEqual({ ragman: 2 });
    show(/^Att göra/);
    expect(await findQuestLink('Textile - Part 1')).toBeTruthy();

    // Operation Aquarius waits for two completed LL1 quests at Therapist (per the wiki); Shortage is one.
    show(/^Låsta/);
    fireEvent.click(questLink('Operation Aquarius - Part 1'));
    const aquarius = await details('Operation Aquarius - Part 1');
    const requirements = within(aquarius).getByRole('region', { name: 'Krav' });
    expect(within(requirements).getByText('Klarade LL1-quests hos Therapist: 1 av 2').closest('.req')?.className).toBe('req no');

    act(() => useStore.getState().markTasks({ 'sanitary-standards-part-1': 'done' }));
    expect(within(requirements).getByText('Klarade LL1-quests hos Therapist: 2 av 2').closest('.req')?.className).toBe('req ok');
  });

  it('finds quests by what they ask for and sorts them', async () => {
    act(() => useStore.getState().setLevel(10));
    await open('#/quests');
    await findQuestLink('Debut');
    show(/^Alla/);
    fireEvent.change(screen.getByRole('textbox', { name: 'Sök quests' }), { target: { value: 'pocket watch' } });
    expect(listed()).toEqual(['Checking']);
    fireEvent.click(screen.getByRole('button', { name: 'Rensa filtren' }));

    fireEvent.change(screen.getByRole('combobox', { name: 'Sortera' }), { target: { value: 'name' } });
    const names = listed();
    expect(names.length).toBeGreaterThan(5);
    expect(names).toEqual([...names].sort((a, b) => (a ?? '').localeCompare(b ?? '')));
    expect(localStorage.getItem('tarkovfieldbook.questSort')).toBe('name');
  });
});

describe('game modes and events', () => {
  it('uses what the wiki says for PvE, with progress of its own', async () => {
    act(() => {
      useStore.getState().setMode('pve');
      useStore.getState().setLevel(8);
      useStore.getState().markTasks({ debut: 'done', 'shootout-picnic': 'done' });
    });
    await open('#/quests/friend-from-the-west-part-1');
    // Friend from the West needs level 8 in PvE and level 10 in PvP.
    let friend = await details('Friend from the West - Part 1');
    expect(within(friend).getByText('Nivå 8+')).toBeTruthy();
    expect(within(friend).getByText('Tillgänglig')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Din profil/ }));
    fireEvent.click(within(await screen.findByRole('group', { name: 'Spelläge' })).getByRole('button', { name: 'PvP' }));
    act(() => {
      useStore.getState().setLevel(8);
      useStore.getState().markTasks({ debut: 'done', 'shootout-picnic': 'done' });
    });
    await waitFor(() => expect(within(screen.getByRole('complementary', { name: 'Friend from the West - Part 1' })).queryByText('Nivå 10+')).toBeTruthy());
    friend = screen.getByRole('complementary', { name: 'Friend from the West - Part 1' });
    expect(within(friend).getByText('Låst')).toBeTruthy();
    expect(useStore.getState().profiles.pve.level).toBe(8);
  });

  it('says on the overview when no event runs', async () => {
    act(() => useStore.getState().setMode('pve'));
    await open('#/');
    expect(await screen.findByText('Inga event pågår just nu')).toBeTruthy();
    expect(screen.getByText('När wikin listar ett event i PvE visas det här, med dess quests samlade.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Escape from Tarkov Wiki' })).toBeTruthy();
  });

  it('has a seasonal mode with its own progress, the running events and the season’s quests from the wiki', async () => {
    act(() => {
      useStore.getState().setMode('seasonal');
      useStore.getState().setFaction('usec');
    });
    await open('#/quests');
    const events = await screen.findByRole('group', { name: 'Event' });
    expect(within(events).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Alla quests',
      'Alla event',
      'The Goons and Black Division Conflict',
      'Season 1: KORD BREACH',
    ]);

    fireEvent.click(within(events).getByRole('button', { name: 'Season 1: KORD BREACH' }));
    const season = screen.getByRole('region', { name: 'Season 1: KORD BREACH' });
    expect(within(season).getByText('9 dagar kvar')).toBeTruthy();
    expect(within(season).getByText(/^3 aug\..*7 dec\. 2026$/)).toBeTruthy();
    expect(within(season).getByText('No Insurance')).toBeTruthy();
    expect(within(season).getByText('3 quests · 2 dolda av filtren')).toBeTruthy();
    expect(noQuestLink('Debut')).toBeNull();

    fireEvent.click(within(season).getByRole('link', { name: 'Uninvited Guests - Part 1' }));
    const guests = await details('Uninvited Guests - Part 1');
    // Reputation is not tracked, so it does not lock the quest.
    expect(within(guests).getByText('Prapor rykte >= 0,2').closest('.req')?.className).toBe('req un');

    fireEvent.click(within(season).getByRole('checkbox', { name: 'Markera Uninvited Guests - Part 1 som klar' }));
    expect(useStore.getState().profiles.seasonal.tasks).toEqual({ 'uninvited-guests-part-1': 'done' });
    expect(useStore.getState().profiles.pvp.tasks).toEqual({});
  });

  it('groups all running events and marks what it cannot check', async () => {
    act(() => useStore.getState().setMode('seasonal'));
    await open('#/quests');
    fireEvent.click(await screen.findByRole('button', { name: 'Alla event' }));
    expect(screen.getByRole('region', { name: 'Season 1: KORD BREACH' })).toBeTruthy();

    // Keep Them in Line needs a quest of an event that is not running, so it may or may not be open.
    const goons = screen.getByRole('region', { name: 'The Goons and Black Division Conflict' });
    expect(within(goons).getByText(/Knight, Big Pipe, and Birdeye/)).toBeTruthy();
    const keep = within(goons).getByRole('link', { name: 'Keep Them in Line' });
    expect(within(keep.closest('li') as HTMLElement).getByText('Troligen tillgänglig')).toBeTruthy();
    fireEvent.click(keep);
    const detail = await details('Keep Them in Line');
    expect(within(detail).getByText('Saving the Mole (klar)').closest('.req')?.className).toBe('req un');
    expect(within(detail).getByText('Låser upp köp: Ophthalmoscope (Mechanic LL2)')).toBeTruthy();

    // The seasonal mode changes quests and the hideout.
    act(() => {
      window.location.hash = '#/quests/delivery-from-the-past';
    });
    expect(within(await details('Delivery from the Past')).getByText('The secure folder does not need to be found in raid.')).toBeTruthy();
    cleanup();

    await open('#/hideout');
    expect(await screen.findByText('Säsongsläget: inga föremål till hideouten behöver vara hittade i raid.')).toBeTruthy();
  });

  it('shows the events on the overview, with their open quests', async () => {
    act(() => useStore.getState().setMode('seasonal'));
    await open('#/');
    expect(await screen.findByRole('heading', { name: 'Event just nu', level: 3 })).toBeTruthy();
    expect(screen.getByText(/^1 av 3 quests öppna · 9 dagar kvar$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Visa questen/ }));
    expect(window.location.hash).toBe('#/quests');
    expect(await screen.findByRole('region', { name: 'Season 1: KORD BREACH' })).toBeTruthy();
  });
});

describe('story', () => {
  it('warns at the story choices that would close the chosen ending', async () => {
    await open('#/story');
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
});

describe('hideout and items', () => {
  it('shows the hideout in English and builds a level with the items it takes', async () => {
    act(() => useStore.getState().setLang('en'));
    await open('#/hideout');
    expect(await screen.findByRole('heading', { name: 'Hideout', level: 1 })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Items' }).length).toBeGreaterThan(0);
    const filter = screen.getByRole('group', { name: 'Show stations' });
    expect(within(filter).getAllByRole('button').map((b) => b.textContent)).toEqual(['0Ready to build', '4Needs items', '0Locked', '0Maxed']);

    const generator = screen.getByText('Generator').closest('a') as HTMLElement;
    expect(generator.textContent).toMatch(/items? left for level 1/);
    fireEvent.click(generator);
    const sheet = await screen.findByRole('dialog', { name: 'Generator' });
    expect(window.location.hash).toBe('#/hideout/generator');
    // Collect everything for level 1, then build it: the items are used up.
    for (const more of within(sheet).getAllByRole('button', { name: /^One more: / })) {
      while (!(more as HTMLButtonElement).disabled) fireEvent.click(more);
    }
    fireEvent.click(within(sheet).getByRole('button', { name: 'Build level 1' }));
    expect(useStore.getState().profiles.pvp.hideout).toEqual({ generator: 1 });
    expect(useStore.getState().profiles.pvp.items).toEqual({});
    expect(within(toasts()).getByText('Built: Generator level 1')).toBeTruthy();
  });

  it('counts a build and a craft down, and says when they are done', async () => {
    const start = Date.now();
    try {
      await open('#/hideout/generator');
      const sheet = await screen.findByRole('dialog', { name: 'Generator' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Starta bygget' }));
      // The level counts as built at once: the game takes its items when the build starts.
      expect(useStore.getState().profiles.pvp.hideout).toEqual({ generator: 1 });
      expect(useStore.getState().profiles.pvp.timers).toEqual({ 'build:generator': { level: 1, doneAt: new Date(start + 3_600_000).toISOString() } });
      expect(within(toasts()).getByText('Byggs: Generator nivå 1')).toBeTruthy();
      const box = within(sheet).getByText('Nivå 1 byggs').closest('.timer') as HTMLElement;
      expect(box.textContent).toContain('om 1 h');
      expect(box.textContent).toContain('Webbläsaren kan inte visa notiser');
      // The next level cannot start before this one is done.
      expect((within(sheet).getByRole('button', { name: 'Starta bygget' }) as HTMLButtonElement).disabled).toBe(true);

      // Started a while ago in the game: the time left is changed.
      fireEvent.click(within(box).getByRole('button', { name: 'Ändra tid' }));
      expect((within(box).getByRole('spinbutton', { name: 'Timmar' }) as HTMLInputElement).value).toBe('1');
      fireEvent.change(within(box).getByRole('spinbutton', { name: 'Timmar' }), { target: { value: '0' } });
      fireEvent.change(within(box).getByRole('spinbutton', { name: 'Minuter' }), { target: { value: '20' } });
      fireEvent.click(within(box).getByRole('button', { name: 'Starta' }));
      expect(box.textContent).toContain('om 20 min');

      // A craft at a station that makes things.
      act(() => useStore.getState().setStationLevel('workbench', 1));
      act(() => {
        window.location.hash = '#/hideout/workbench';
      });
      const bench = await screen.findByRole('dialog', { name: 'Workbench' });
      fireEvent.click(within(bench).getByRole('button', { name: 'Räkna ned en tillverkning' }));
      fireEvent.change(within(bench).getByRole('textbox', { name: 'Vad tillverkas? (frivilligt)' }), { target: { value: ' Weapon parts ' } });
      fireEvent.change(within(bench).getByRole('spinbutton', { name: 'Timmar' }), { target: { value: '2' } });
      fireEvent.click(within(bench).getByRole('button', { name: 'Starta' }));
      expect(useStore.getState().profiles.pvp.timers['craft:workbench']).toEqual({ name: 'Weapon parts', doneAt: new Date(start + 7_200_000).toISOString() });
      expect(within(bench).getByText('Tillverkar Weapon parts').closest('.timer')?.textContent).toContain('om 2 h');

      // On the tiles, and on the overview.
      act(() => {
        window.location.hash = '#/hideout';
      });
      const tile = (name: string) => screen.getByText(name, { selector: '.stn b' }).closest('a') as HTMLElement;
      await screen.findByRole('group', { name: 'Visa stationer' });
      // Stations with a countdown come first, the soonest done first.
      expect([...document.querySelectorAll('.stn b')].slice(0, 2).map((b) => b.textContent)).toEqual(['Generator', 'Workbench']);
      expect(tile('Generator').textContent).toContain('Nivå 1 byggs, om 20 min');
      expect(tile('Workbench').textContent).toContain('Tillverkar, om 2 h');
      act(() => {
        window.location.hash = '#/';
      });
      const card = (await screen.findByRole('heading', { name: 'Hideout', level: 3 })).closest('section') as HTMLElement;
      expect(within(card).getByText('Generator 1').closest('li')?.textContent).toContain('Byggs');
      expect(within(card).getByText('Workbench · Weapon parts').closest('li')?.textContent).toContain('om 2 h');

      // Time passes while the computer sleeps: the app looks again when it shows, and says so.
      act(() => {
        vi.setSystemTime(start + 21 * 60_000);
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(within(toasts()).getByText('Generator nivå 1 är klar')).toBeTruthy();
      expect(within(card).getByText('Generator 1').closest('li')?.textContent).toContain('Klar');

      // Done: the panel says so, and the countdown is removed.
      act(() => {
        window.location.hash = '#/hideout/generator';
      });
      const done = await screen.findByRole('dialog', { name: 'Generator' });
      fireEvent.click(within(done).getByRole('button', { name: 'Ta bort nedräkningen: Nivå 1 byggs' }));
      expect(Object.keys(useStore.getState().profiles.pvp.timers)).toEqual(['craft:workbench']);
      expect(within(done).queryByText('Nivå 1 är klar')).toBeNull();
    } finally {
      vi.setSystemTime(start);
    }
  });

  it('counts the items to collect and says what to keep', async () => {
    act(() => useStore.getState().setLevel(10));
    await open('#/items');
    const heading = await screen.findByRole('heading', { level: 2, name: /kvar att samla$/ });
    const before = heading.textContent;
    // The button is named by its count and the item ("0/2 · Har samlat alla …"); the count changes.
    const label = screen.getAllByRole('button', { name: /Har samlat alla / })[0].getAttribute('aria-label') ?? '';
    const item = label.slice(label.indexOf('Har samlat alla '));
    const name = (text: string) => text.endsWith(item);
    fireEvent.click(screen.getByRole('button', { name }));
    // Collected, it moves down to the done ones.
    expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('true');
    expect(heading.textContent).not.toBe(before);
    expect(Object.keys(useStore.getState().profiles.pvp.items)).toHaveLength(1);

    // Keep or sell: any item, and what still needs it.
    fireEvent.change(screen.getByRole('searchbox', { name: 'Sök ett föremål' }), { target: { value: 'machinery' } });
    const hit = await screen.findByRole('button', { name: /Machinery key/ });
    expect(hit.textContent).toContain('Behåll (nyckel)');
    fireEvent.click(hit);
    expect(await screen.findByRole('heading', { name: 'Machinery key', level: 3 })).toBeTruthy();
    expect(window.location.hash).toBe('#/items/machinery-key');
    expect(screen.getByRole('link', { name: 'Checking' }).closest('li')?.textContent).toContain('nyckel till questen · låst än');
  });

  it('says how to get an item: where it is found, and the crafts and trades that give it', async () => {
    await open('#/items/gas-analyzer');
    const panel = (await screen.findByRole('heading', { name: 'Så får du tag på den', level: 4 })).closest('.getit') as HTMLElement;
    expect([...panel.querySelectorAll('.foundin .chip')].map((c) => c.textContent)).toEqual(['Toolbox', 'Technical supply crate', 'PC block']);
    // A craft at the Workbench: two spark plugs, and a screwdriver it gives back.
    const craft = within(panel).getByRole('link', { name: 'Workbench nivå 1' }).closest('li') as HTMLElement;
    expect(within(craft).getByRole('link', { name: 'Spark plug ×2' }).getAttribute('href')).toBe('#/items/spark-plug');
    expect(within(craft).getByRole('link', { name: 'Screwdriver (verktyg, du får tillbaka det)' })).toBeTruthy();
    expect(craft.textContent).toContain('45 min');
    expect(craft.textContent).toContain('Kräver Workbench nivå 1');
    // A trade with Therapist, at loyalty level 2 once Shortage is done.
    const trade = within(panel).getByText('Therapist LL2').closest('li') as HTMLElement;
    expect(trade.textContent).toContain('Kräver Therapist LL2 · questen Shortage');

    act(() => {
      const s = useStore.getState();
      s.setStationLevel('workbench', 1);
      s.setTraderLevel('therapist', 2);
      s.markTasks({ shortage: 'done' });
    });
    expect(craft.textContent).toContain('Tillgänglig för dig nu');
    expect(trade.textContent).toContain('Tillgänglig för dig nu');

    // An item the wiki says nothing about.
    act(() => {
      window.location.hash = '#/items/machinery-key';
    });
    expect(await screen.findByText('Wikin nämner inga platser, recept eller byten för den.')).toBeTruthy();
  });

  it("lists a station's crafts by level, and counts a craft down in one click", async () => {
    const start = Date.now();
    act(() => useStore.getState().setStationLevel('workbench', 1));
    await open('#/hideout/workbench');
    const sheet = await screen.findByRole('dialog', { name: 'Workbench' });
    const crafts = within(sheet).getByText('Tillverkning').closest('details') as HTMLElement;
    expect(crafts.querySelector('summary')?.textContent).toContain('1 av 2 går att göra nu');
    expect([...crafts.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Nivå 1', 'Nivå 2inte byggd än']);
    // Level 2 brings a craft that needs power and a quest.
    expect(within(sheet).getByText('Nivå 2', { selector: '.lvlcard h4' }).textContent).toContain('1 nytt recept');
    const marker = within(crafts).getByRole('link', { name: 'MS2000 Marker' }).closest('li') as HTMLElement;
    expect(marker.textContent).toContain('Kräver el');
    expect(marker.textContent).toContain('Kräver Workbench nivå 2 · questen Shortage');
    expect(within(marker).queryByRole('button', { name: 'Räkna ned' })).toBeNull();

    // The gas analyzer can be made: its countdown starts with its name and time.
    const gas = within(crafts).getByRole('link', { name: 'Gas analyzer' }).closest('li') as HTMLElement;
    fireEvent.click(within(gas).getByRole('button', { name: 'Räkna ned' }));
    expect(useStore.getState().profiles.pvp.timers['craft:workbench']).toEqual({ name: 'Gas analyzer', doneAt: new Date(start + 2_700_000).toISOString() });
    expect(within(toasts()).getByText('Räknar ned Gas analyzer')).toBeTruthy();
    expect(gas.textContent).toContain('om 45 min');
    expect(within(sheet).getByText('Tillverkar Gas analyzer').closest('.timer')?.textContent).toContain('om 45 min');
    // Started by mistake: undone.
    fireEvent.click(within(toasts()).getByRole('button', { name: 'Ångra' }));
    expect(useStore.getState().profiles.pvp.timers).toEqual({});
  });

  it('counts a hand-over that names no item as a row of its own', async () => {
    await open('#/items');
    fireEvent.click(await screen.findByRole('button', { name: 'Allt kvar' }));
    // "Hand over 7 USEC dogtags" links to no item page: its words are the item, with no link.
    const name = screen.getByText('Hand over 7 USEC dogtags');
    expect(name.closest('a')).toBeNull();
    const counter = screen.getByRole('button', { name: '0/7 · Har samlat alla Hand over 7 USEC dogtags' });
    fireEvent.click(counter);
    expect(useStore.getState().profiles.pvp.items).toEqual({ 'text:friend-from-the-west-part-1-2': 7 });
  });
});

describe('maps', () => {
  it('shows the chosen map and what the wiki says about it', async () => {
    await open('#/map');
    // The map with open quests until another is chosen.
    await waitFor(() => expect(window.location.hash).toBe('#/map/customs'));
    const panel = await screen.findByRole('region', { name: 'Quests på Customs' });
    fireEvent.click(within(panel).getByRole('tab', { name: 'Om banan' }));
    expect(within(panel).getByRole('heading', { name: 'Om Customs' })).toBeTruthy();
    expect(within(panel).getByText(/^An industrial area next to the factory/)).toBeTruthy();
    expect(within(panel).getByText('PMC 3 · Scav 1 · Delade 2')).toBeTruthy();
    expect(within(panel).getByText('Factory, Interchange')).toBeTruthy();
    expect(within(panel).getByText('Reshala, Partisan')).toBeTruthy();
    expect(within(panel).getByText('2 nycklar, 1 används i quests')).toBeTruthy();
    expect(within(panel).getByText('2 låsta dörrar · 1 gömmor')).toBeTruthy();
    expect(within(panel).getByRole('img', { name: '3D Map över Customs' })).toBeTruthy();
    expect(within(panel).getByRole('link', { name: 'Interaktiv karta (wikin)' }).getAttribute('href')).toBe(
      'https://escapefromtarkov.fandom.com/wiki/Map:Customs',
    );

    // The full list says which extracts are not always open, what they cost and which work once.
    fireEvent.click(within(panel).getByText('Alla uttag och transiter (8)'));
    const dorms = within(panel).getByText('Dorms V-Ex').closest('li') as HTMLElement;
    expect(within(dorms).getByText('inte alltid öppet · kan användas en gång')).toBeTruthy();
    expect(within(dorms).getByText('5000 Roubles per player; Maximum of 4 players')).toBeTruthy();
    fireEvent.click(within(panel).getByText('Alla nycklar (2)'));
    expect(within(panel).getByRole('link', { name: 'Machinery key' }).closest('li')?.textContent).toContain('quest');

    // Another map from the picker; Woods has no map picture on the wiki.
    fireEvent.click(within(panel).getByRole('button', { name: /^Välj bana/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: /^Välj bana/ })).getByRole('button', { name: /^Woods/ }));
    expect(await screen.findByRole('heading', { name: 'Om Woods' })).toBeTruthy();
    expect(screen.getByText('Wikin har ingen interaktiv karta över Woods.')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Quests på Woods' })).queryByRole('img')).toBeNull();
  });

  it('shows the active quests on a map with their places and the pictures of their guides', async () => {
    act(() => {
      useStore.getState().setLevel(2);
      useStore.getState().markTasks({ debut: 'done' });
    });
    await open('#/map/customs');
    const panel = await screen.findByRole('region', { name: 'Quests på Customs' });
    // The wiki's markers and the quest's pins on the map, by layer.
    await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Checking: Tanker Truck"]')).toBeTruthy());
    expect(document.querySelector('.leaflet-marker-icon[title="ZB-1011"]')).toBeTruthy();
    expect(document.querySelector('.leaflet-marker-icon[title="Dorm Room 114"]')).toBeNull();
    // The place its guide picture marks has a pin too, with the marked area drawn around it.
    expect(document.querySelector('.leaflet-marker-icon[title="Checking: Truck location marked on map"]')).toBeTruthy();
    expect(document.querySelector('path.mzone')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Lager' }));
    expect(screen.getByRole('checkbox', { name: /^Questplatser/ }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Låsta dörrar/ }));
    expect(document.querySelector('.leaflet-marker-icon[title="Dorm Room 114"]')).toBeTruthy();

    // A quest opens with its objectives, places and pictures.
    const quest = within(panel).getByRole('button', { name: /^Checking/ });
    expect(quest.textContent).toContain('2 platser');
    fireEvent.click(quest);
    expect(within(panel).getByText('Find the Bronze pocket watch on Customs')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Tanker Truck' }));
    const place = screen.getByRole('region', { name: 'Tanker Truck' });
    expect(within(place).getByText('dörr som nyckeln öppnar')).toBeTruthy();
    expect(within(place).getByRole('link', { name: 'Öppna questen' }).getAttribute('href')).toBe('#/quests/checking');

    // The guide's place belongs to the only objective on the map that sends you to a place: the
    // objective shows it, the card names the objective, and ticking it there marks the place done.
    expect(within(panel.querySelector('.places') as HTMLElement).queryByRole('button', { name: /^Truck location/ })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Visa platsen på kartan' }));
    const marked = screen.getByRole('region', { name: 'Truck location marked on map' });
    expect(within(marked).getByText('Mål 1 av 2')).toBeTruthy();
    expect(within(marked).getByText('Find the Bronze pocket watch on Customs')).toBeTruthy();
    fireEvent.click(within(marked).getByRole('button', { name: 'Bocka av målet' }));
    expect(useStore.getState().profiles.pvp.objectives).toMatchObject({ 'checking-1': true });
    await waitFor(() => expect(document.querySelector('.leaflet-marker-icon.done[title="Checking: Truck location marked on map"]')).toBeTruthy());
    fireEvent.click(within(marked).getByRole('button', { name: 'Avbockat' }));

    // A picture opens large, Escape closes it.
    fireEvent.click(within(panel.querySelector('.gal') as HTMLElement).getByRole('button', { name: 'Truck location marked on map' }));
    const dialog = screen.getByRole('dialog', { name: 'Truck location marked on map' });
    expect(within(dialog).getByRole('img').getAttribute('src')).toMatch(/Checking_Map\.png\/revision\/latest\/scale-to-width-down\/1600$/);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    // What to bring, in a tab of its own.
    fireEvent.click(within(panel).getByRole('tab', { name: /^Ta med/ }));
    expect(within(panel).getByText('Machinery key')).toBeTruthy();

    // A marker of the wiki tells what it is.
    fireEvent.click(document.querySelector('.leaflet-marker-icon[title="ZB-1011"]') as HTMLElement);
    const exit = screen.getByRole('region', { name: 'ZB-1011' });
    expect(within(exit).getByText('Uttag för PMC')).toBeTruthy();
    expect(within(exit).getByRole('img', { name: 'ZB-1011' })).toBeTruthy();
    fireEvent.click(within(exit).getByRole('button', { name: 'Stäng' }));
    expect(screen.queryByRole('region', { name: 'ZB-1011' })).toBeNull();
  });

  it('opens a quest in the list when its marker is chosen on the map, where the list shows, and closes it from the free ground', async () => {
    act(() => {
      useStore.getState().setLevel(2);
      useStore.getState().markTasks({ debut: 'done' });
    });
    await open('#/map/customs');
    const panel = await screen.findByRole('region', { name: 'Quests på Customs' });
    await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Checking: Tanker Truck"]')).toBeTruthy());
    const marker = () => document.querySelector('.leaflet-marker-icon[title="Checking: Tanker Truck"]') as HTMLElement;
    const checking = () => within(panel).getByRole('button', { name: /^Checking/ });
    expect(checking().getAttribute('aria-expanded')).toBe('false');

    // From another tab: the quests come back, and Checking opens there with its objectives, beside its place's card.
    fireEvent.click(within(panel).getByRole('tab', { name: /^Ta med/ }));
    fireEvent.click(marker());
    expect(within(panel).getByRole('tab', { name: /^Quests/ }).getAttribute('aria-selected')).toBe('true');
    expect(checking().getAttribute('aria-expanded')).toBe('true');
    expect(within(panel).getByText('Find the Bronze pocket watch on Customs')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Tanker Truck' })).toBeTruthy();

    // A marker of the wiki leaves the list as it is, and closing its card leaves the quest open.
    const dimmed = () => document.querySelectorAll('.leaflet-marker-icon.dim').length;
    fireEvent.click(document.querySelector('.leaflet-marker-icon[title="ZB-1011"]') as HTMLElement);
    expect(checking().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(screen.getByRole('region', { name: 'ZB-1011' })).getByRole('button', { name: 'Stäng' }));
    expect(checking().getAttribute('aria-expanded')).toBe('true');
    expect(dimmed()).toBeGreaterThan(0);

    // A click on the map's free ground closes the quest and the card: every marker shows again.
    fireEvent.click(marker());
    expect(screen.getByRole('region', { name: 'Tanker Truck' })).toBeTruthy();
    fireEvent.click(document.querySelector('.leaflet-container') as HTMLElement);
    expect(checking().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('region', { name: 'Tanker Truck' })).toBeNull();
    expect(dimmed()).toBe(0);

    // With the panel folded away, the marker shows its card and leaves the list alone.
    fireEvent.click(within(panel).getByRole('button', { name: 'Fäll ihop panelen' }));
    fireEvent.click(marker());
    expect(screen.getByRole('region', { name: 'Tanker Truck' })).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Visa panelen' }));
    expect(checking().getAttribute('aria-expanded')).toBe('false');
  });

  it('shows a place approved for several objectives under each of them, and its card offers them all', async () => {
    const b = await loadBundle('pvp');
    // The Tanker Truck is the door of a key the quest needs; approved by hand for both objectives.
    const door = b.maps.pins.checking[0];
    door.objectives = [0, 1];
    act(() => {
      useStore.getState().setLevel(2);
      useStore.getState().markTasks({ debut: 'done' });
    });
    try {
      await open('#/map/customs');
      const panel = await screen.findByRole('region', { name: 'Quests på Customs' });
      fireEvent.click(within(panel).getByRole('button', { name: /^Checking/ }));
      expect(within(panel).getByRole('button', { name: 'Visa de 2 platserna på kartan' })).toBeTruthy();
      expect(within(panel).getByRole('button', { name: 'Visa platsen på kartan' })).toBeTruthy();
      // Linked to the objectives, it is no longer among the quest's other places.
      expect(panel.querySelector('.places')).toBeNull();

      fireEvent.click(within(panel).getByRole('button', { name: 'Visa platsen på kartan' }));
      const card = screen.getByRole('region', { name: 'Tanker Truck' });
      expect(within(card).getByText('Platsen hör till alla de här målen')).toBeTruthy();
      expect(within(card).getByText('Find the Bronze pocket watch on Customs')).toBeTruthy();
      expect(within(card).getByText('Hand over the pocket watch')).toBeTruthy();
    } finally {
      delete door.objectives;
    }
  });

  it('shows only the container types chosen', async () => {
    const b = await loadBundle('pvp');
    const plan = b.plans.get('customs')!;
    const extra = [
      { kind: 'container' as const, x: 100, y: 100, title: 'Toolbox' },
      { kind: 'container' as const, x: 200, y: 200, title: 'Weapon box (6x2)' },
      { kind: 'container' as const, x: 300, y: 300, title: 'Weapon Box (4x4)' },
    ];
    plan.markers.push(...extra);
    try {
      await open('#/map/customs');
      await screen.findByRole('region', { name: 'Quests på Customs' });
      fireEvent.click(screen.getByRole('button', { name: 'Lager' }));
      fireEvent.click(screen.getByRole('checkbox', { name: /^Behållare/ }));
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Sports Bag"]')).toBeTruthy());
      // The types, the most common first; none chosen shows them all.
      const types = screen.getByRole('group', { name: 'Behållartyper' });
      expect(within(types).getAllByRole('button').map((x) => x.textContent)).toEqual(['Alla', 'Weapon box 2', 'Sports Bag 1', 'Toolbox 1']);
      expect(within(types).getByRole('button', { name: 'Alla' }).getAttribute('aria-pressed')).toBe('true');

      fireEvent.click(within(types).getByRole('button', { name: /^Weapon box/ }));
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Sports Bag"]')).toBeNull());
      expect(document.querySelectorAll('.leaflet-marker-icon[title^="Weapon"]').length).toBe(2);
      expect(screen.getByRole('checkbox', { name: /^Behållare/ }).textContent).toMatch(/2$/);

      fireEvent.click(within(types).getByRole('button', { name: 'Alla' }));
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Sports Bag"]')).toBeTruthy());
    } finally {
      plan.markers.splice(plan.markers.length - extra.length, extra.length);
    }
  });

  it('points out the containers that may hold what the player still needs', async () => {
    const b = await loadBundle('pvp');
    const plan = b.plans.get('customs')!;
    // The Medstation's first level needs a Salewa, which its wiki page says is found in medcases.
    const extra = [
      { kind: 'container' as const, x: 100, y: 100, title: 'Medcase' },
      { kind: 'container' as const, x: 200, y: 200, title: 'Medcase' },
    ];
    plan.markers.push(...extra);
    try {
      await open('#/map/customs');
      const panel = await screen.findByRole('region', { name: 'Quests på Customs' });
      fireEvent.click(screen.getByRole('button', { name: 'Lager' }));
      fireEvent.click(screen.getByRole('button', { name: 'Behövs' }));
      // The containers layer shows only the types that may hold something needed.
      expect(screen.getByRole('checkbox', { name: /^Behållare/ }).getAttribute('aria-checked')).toBe('true');
      const types = screen.getByRole('group', { name: 'Behållartyper' });
      expect(within(types).getByRole('button', { name: 'Det du behöver' }).getAttribute('aria-pressed')).toBe('true');
      expect(within(types).getByRole('button', { name: /^Medcase 2/ }).textContent).toContain('1 föremål du behöver kan finnas här');
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Sports Bag"]')).toBeNull());
      expect(document.querySelectorAll('.leaflet-marker-icon[title="Medcase"]').length).toBe(2);

      // A medcase says what it may hold.
      fireEvent.click(document.querySelector('.leaflet-marker-icon[title="Medcase"]') as HTMLElement);
      const card = screen.getByRole('region', { name: 'Medcase' });
      expect(within(card).getByText('Kan innehålla det du behöver')).toBeTruthy();
      expect(within(card).getByRole('link', { name: 'Salewa first aid kit' }).closest('li')?.textContent).toContain('×4');

      // The items tab says where each item is found, and shows those places on the map.
      fireEvent.click(within(types).getByRole('button', { name: 'Alla' }));
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Sports Bag"]')).toBeTruthy());
      fireEvent.click(within(panel).getByRole('tab', { name: /^Föremål/ }));
      const places = within(panel).getByRole('button', { name: 'Visa var Salewa first aid kit kan finnas på kartan' });
      expect(places.textContent).toBe('Medcase · Reshala and his guards');
      fireEvent.click(places);
      expect(within(toasts()).getByText('Visar var Salewa first aid kit kan finnas')).toBeTruthy();
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Sports Bag"]')).toBeNull());
      expect(document.querySelectorAll('.leaflet-marker-icon[title="Medcase"]').length).toBe(2);
    } finally {
      plan.markers.splice(plan.markers.length - extra.length, extra.length);
    }
  });

  it('shows where cultists appear, from the wiki', async () => {
    const b = await loadBundle('pvp');
    const plan = b.plans.get('customs')!;
    const title = 'Construction area';
    // The sample Customs has no cultist markers. One area, covered by two circles.
    plan.cultists = {
      text: 'A cultist priest with 4 warriors, in the construction area.',
      when: 'Cultists appear between 22:00 and 7:00.',
      areas: [
        { x: 1700, y: 870, r: 300, title },
        { x: 2025, y: 645, r: 395, title },
      ],
      picture: 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images/8/8b/CustomsCultistMap.png/revision/latest',
    };
    try {
      await open('#/map/customs');
      await screen.findByRole('region', { name: 'Quests på Customs' });
      expect(document.querySelector('path.mcult')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Lager' }));
      const layer = screen.getByRole('checkbox', { name: /^Kultister/ });
      expect(layer.textContent).toMatch(/1$/);
      fireEvent.click(layer);
      await waitFor(() => expect(document.querySelectorAll('path.mcult').length).toBe(2));
      expect(screen.getByText('Wikin om kultisterna här:')).toBeTruthy();

      // A circle says what the wiki says, with the wiki's picture that marks the area.
      fireEvent.click(document.querySelector('path.mcult') as Element);
      const card = screen.getByRole('region', { name: title });
      expect(within(card).getByText('Kultister')).toBeTruthy();
      expect(within(card).getByText('A cultist priest with 4 warriors, in the construction area. Cultists appear between 22:00 and 7:00.')).toBeTruthy();
      expect(within(card).getByRole('img', { name: title }).getAttribute('src')).toContain('CustomsCultistMap.png/revision/latest/scale-to-width-down/480');

      fireEvent.click(screen.getByRole('checkbox', { name: /^Kultister/ }));
      await waitFor(() => expect(document.querySelector('path.mcult')).toBeNull());
      expect(screen.queryByText('Wikin om kultisterna här:')).toBeNull();
    } finally {
      delete plan.cultists;
    }
  });

  it('shows where the player is from their screenshots in the game', async () => {
    const b = await loadBundle('pvp');
    const plan = b.plans.get('customs')!;
    // Pixels are metres on this map: x and z are the point on the picture.
    plan.position = { flip: false, a: 1, b: 0, tx: 0, ty: 0, error: 0 };
    const shot = (time: string, x: number, z: number) => `2026-11-28[${time}]_${x}, 4.2, ${z}_0, 0.70711, 0, 0.70711_9.81 (0).png`;
    const names = [shot('10-05', 300, 400)];
    const folder = {
      name: 'Screenshots',
      kind: 'directory',
      async *values() {
        for (const name of [...names]) yield { kind: 'file', name };
      },
    };
    try {
      // A browser that cannot read folders shows no button.
      await open('#/map/customs');
      await screen.findByRole('region', { name: 'Quests på Customs' });
      expect(screen.queryByRole('button', { name: 'Din position' })).toBeNull();
      cleanup();

      Object.assign(window, { showDirectoryPicker: vi.fn(async () => folder) });
      await open('#/map/customs');
      await screen.findByRole('region', { name: 'Quests på Customs' });
      fireEvent.click(screen.getByRole('button', { name: 'Din position' }));
      // The screenshot from 10:05 is from an earlier raid.
      await screen.findByText('Ta en skärmdump i spelet (Print Screen), så visas du här');
      expect(screen.getByRole('button', { name: 'Din position' }).getAttribute('aria-pressed')).toBe('true');
      expect(document.querySelector('.leaflet-marker-icon[title="Du"]')).toBeNull();

      // A screenshot in the raid: the player on the map, looking right (east).
      names.push(shot('12-00', 1200, 900));
      act(() => void window.dispatchEvent(new Event('focus')));
      await screen.findByText('Du, enligt skärmdumpen från 12:00');
      const me = document.querySelector('.leaflet-marker-icon[title="Du"]') as HTMLElement;
      expect(me.querySelector('.beam')?.getAttribute('transform')).toBe('rotate(0)');

      // Ending raid mode ends the raid: the player leaves the map until the next screenshot.
      const raidMode = () => screen.getByRole('button', { name: 'Raidläge' });
      fireEvent.click(raidMode());
      fireEvent.click(screen.getByRole('button', { name: 'Avsluta' }));
      expect(raidMode().getAttribute('aria-pressed')).toBe('false');
      await screen.findByText('Ta en skärmdump i spelet (Print Screen), så visas du här');
      expect(document.querySelector('.leaflet-marker-icon[title="Du"]')).toBeNull();
      expect(screen.getByRole('button', { name: 'Din position' }).getAttribute('aria-pressed')).toBe('true');
      names.push(shot('12-00', 1300, 900));
      act(() => void window.dispatchEvent(new Event('focus')));
      await screen.findByText('Du, enligt skärmdumpen från 12:00');
      expect(document.querySelector('.leaflet-marker-icon[title="Du"]')).toBeTruthy();

      // In the middle of a raid, a look at the quests keeps it.
      fireEvent.click(raidMode());
      act(() => {
        window.location.hash = '#/quests';
      });
      await waitFor(() => expect(document.querySelector('.listcol')).toBeTruthy());
      act(() => {
        window.location.hash = '#/map/customs';
      });
      await screen.findByText('Du, enligt skärmdumpen från 12:00');
      expect(document.querySelector('.leaflet-marker-icon[title="Du"]')).toBeTruthy();

      // Another map in raid mode ends it too: the position does not follow to Woods, nor back.
      fireEvent.click(raidMode());
      expect(raidMode().getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: /^Välj bana/ }));
      fireEvent.click(within(screen.getByRole('dialog', { name: /^Välj bana/ })).getByRole('button', { name: /^Woods/ }));
      await screen.findByRole('region', { name: 'Quests på Woods' });
      expect(useShots.getState()).toMatchObject({ on: true, shot: null });
      cleanup();
      await open('#/map/customs');
      await screen.findByText('Ta en skärmdump i spelet (Print Screen), så visas du här');
      expect(document.querySelector('.leaflet-marker-icon[title="Du"]')).toBeNull();

      // One taken on another map is not on this picture.
      names.push(shot('12-01', 5000, 900));
      act(() => void window.dispatchEvent(new Event('focus')));
      await screen.findByText('Skärmdumpen från 12:01 är inte tagen på Customs');
      expect(document.querySelector('.leaflet-marker-icon[title="Du"]')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Sluta visa din position' }));
      expect(screen.queryByText(/^Skärmdumpen från/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Din position' }).getAttribute('aria-pressed')).toBe('false');
    } finally {
      stopShots();
      localStorage.removeItem('tarkovfieldbook.shotCleared');
      delete plan.position;
      delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    }
  });

  it('shows where friends are, from their screenshots, and offers to follow the screenshots again after a reload', async () => {
    const b = await loadBundle('pvp');
    const plan = b.plans.get('customs')!;
    plan.position = { flip: false, a: 1, b: 0, tx: 0, ty: 0, error: 0 };
    const view = forFriends(emptyProfile());
    const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    const friend = (name: string, color: number, at: string) => {
      const data: FriendPayload = {
        v: 1,
        name,
        updatedAt: at,
        profiles: { pvp: view, pve: view, seasonal: view },
        pos: { mapId: 'customs', mode: 'pvp', x: 600, z: 500, q: [0, 0.70711, 0, 0.70711], at },
      };
      return { id: name.padEnd(22, 'x'), key: 'k'.repeat(43), name, added: '', color, data };
    };
    const folder = { name: 'Screenshots', kind: 'directory', async *values() {} };
    try {
      // Erik took a screenshot two minutes ago; Anna's is from an earlier raid.
      act(() => useSync.setState({ friends: [friend('Erik', 1, ago(2)), friend('Anna', 2, ago(40))] }));
      Object.assign(window, { showDirectoryPicker: vi.fn(async () => folder) });
      await open('#/map/customs');
      await screen.findByRole('region', { name: 'Quests på Customs' });
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon.mate[title="Erik · 2 min sedan"]')).toBeTruthy());
      expect(document.querySelectorAll('.leaflet-marker-icon.mate')).toHaveLength(1);
      expect(document.querySelector('.leaflet-tooltip.matelabel')?.textContent).toBe('Erik · 2 min sedan');

      // Followed before a reload, and the browser wants a click: the map offers it.
      act(() => useShots.setState({ resume: 'Screenshots' }));
      const chip = await screen.findByText('Visa din position igen, från Screenshots');
      fireEvent.click(screen.getByRole('button', { name: 'Visa' }));
      await waitFor(() => expect(chip.isConnected).toBe(false));
      expect(screen.getByRole('button', { name: 'Din position' }).getAttribute('aria-pressed')).toBe('true');
    } finally {
      stopShots();
      delete plan.position;
      delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
      act(() => useSync.setState(emptySync(), true));
    }
  });

  it('opens a quest’s map from its details', async () => {
    act(() => {
      useStore.getState().setLevel(2);
      useStore.getState().markTasks({ debut: 'done' });
    });
    await open('#/quests/checking');
    fireEvent.click(within(await details('Checking')).getByRole('link', { name: 'Kartan' }));
    await waitFor(() => expect(window.location.hash).toBe('#/map/customs'));
    // The quest is open in the map's panel.
    const panel = await screen.findByRole('region', { name: 'Quests på Customs' });
    expect(within(panel).getByRole('button', { name: /^Checking/ }).getAttribute('aria-expanded')).toBe('true');
    expect(useUI.getState().focus).toBeNull();
  });

  it('lists the quests that may be open on a map', async () => {
    act(() => useStore.getState().setMode('seasonal'));
    await open('#/map/woods');
    const panel = await screen.findByRole('region', { name: 'Quests på Woods' });
    fireEvent.click(within(panel).getByRole('tab', { name: /^Quests/ }));
    // Keep Them in Line waits for a quest the season does not have, so it may be open.
    expect(within(panel).getByRole('button', { name: /^Keep Them in Line/ }).textContent).toContain('Troligen tillgänglig');
  });
});

describe('search, settings and the first visit', () => {
  it('searches everything and runs commands', async () => {
    await open('#/');
    await screen.findByRole('heading', { level: 2, name: /PMC på nivå 1$/ });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: 'Sök överallt' });
    fireEvent.change(input, { target: { value: 'nivå 25' } });
    expect(screen.getByRole('option', { selected: true }).textContent).toContain('Sätt nivå till 25');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(useStore.getState().profiles.pvp.level).toBe(25);
    expect(screen.queryByRole('dialog', { name: 'Sök överallt' })).toBeNull();

    fireEvent.keyDown(window, { key: '/' });
    fireEvent.change(await screen.findByRole('combobox', { name: 'Sök överallt' }), { target: { value: 'checking' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Quests' })).getByRole('option', { name: /^Checking/ }));
    expect(window.location.hash).toBe('#/quests/checking');
  });

  it('names the wiki as the source of the data', async () => {
    await open('#/settings');
    const sheet = await screen.findByRole('dialog', { name: 'Inställningar' });
    expect(window.location.hash).toBe('#/');
    expect(within(sheet).getByText(/^Källa: Exempeldata \(inte riktig speldata\)/)).toBeTruthy();
    expect(within(sheet).getByText('14 quests, 7 handlare, 4 hideout-stationer, 3 kartor')).toBeTruthy();
    expect(screen.queryByText(/tarkov\.dev/)).toBeNull();
    expect(screen.getByText('Exempeldata: den riktiga speldatan hämtas från Escape from Tarkov Wiki när sidan byggs.')).toBeTruthy();
  });

  it('switches language and style in the settings', async () => {
    await open('#/');
    await screen.findByRole('heading', { level: 2, name: /PMC på nivå 1$/ });
    fireEvent.click(screen.getAllByRole('button', { name: 'Inställningar' })[0]);
    const sheet = await screen.findByRole('dialog', { name: 'Inställningar' });
    fireEvent.click(within(within(sheet).getByRole('group', { name: 'Språk' })).getByRole('button', { name: 'English' }));
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Overview' }).length).toBeGreaterThan(0);
    expect(document.documentElement.lang).toBe('en');

    fireEvent.click(screen.getByRole('button', { name: /^M90/ }));
    expect(useStore.getState().settings.theme).toBe('m90');
    expect(document.documentElement.dataset.theme).toBe('m90');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sets up a profile in three steps on the first visit', async () => {
    act(() => useStore.getState().setOnboarded(false));
    await open('#/');
    const intro = await screen.findByRole('dialog', { name: 'Kom igång' });
    fireEvent.click(within(intro).getByRole('button', { name: /^Min profil/ }));
    fireEvent.click(within(within(intro).getByRole('group', { name: 'Spelläge' })).getByRole('button', { name: /^PvE/ }));
    fireEvent.click(within(within(intro).getByRole('group', { name: 'Fraktion' })).getByRole('button', { name: /^BEAR/ }));
    fireEvent.click(within(intro).getByRole('button', { name: /^Nästa/ }));
    fireEvent.change(within(intro).getByRole('slider', { name: 'Nivå' }), { target: { value: '9' } });
    fireEvent.click(within(intro).getByRole('button', { name: /^Nästa/ }));
    fireEvent.change(within(intro).getAllByRole('combobox')[0], { target: { value: 'checking' } });
    expect(within(intro).getByRole('status').textContent).toMatch(/^2 quests markeras som klara, \d+ blir tillgängliga?$/);
    fireEvent.click(within(intro).getByRole('button', { name: /^Klar, visa min översikt/ }));

    expect(screen.queryByRole('dialog', { name: 'Kom igång' })).toBeNull();
    const { settings, profiles } = useStore.getState();
    expect(settings).toMatchObject({ mode: 'pve', onboarded: true });
    expect(profiles.pve).toMatchObject({ faction: 'bear', level: 9, tasks: { debut: 'done', checking: 'done' } });
    expect(profiles.pvp.tasks).toEqual({});
  });

  it('starts from an example profile that can be undone on the first visit', async () => {
    act(() => {
      useStore.getState().setOnboarded(false);
      useStore.getState().setLevel(7);
    });
    await open('#/');
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Kom igång' })).getByRole('button', { name: /^Utforska/ }));
    expect(useStore.getState().profiles.pvp.source).toBe('demo');
    expect(await screen.findByRole('button', { name: 'Exempelprofil · byt till din egen' })).toBeTruthy();
    // The earlier profile had progress: the toast brings it back.
    fireEvent.click(within(toasts()).getByRole('button', { name: 'Ångra' }));
    expect(useStore.getState().profiles.pvp.level).toBe(7);
    expect(useStore.getState().profiles.pvp.source).toBeUndefined();
    expect(useStore.getState().settings.onboarded).toBe(true);
  });
});

describe('design and safety', () => {
  it('opens the quests and stations that a figure on the overview counts', async () => {
    await open('#/');
    await screen.findByRole('heading', { level: 2, name: /PMC på nivå 1$/ });
    act(() => useQuestFilters.setState({ trader: 'prapor', q: 'x' }));
    fireEvent.click(screen.getByRole('button', { name: /Kappa$/ }));
    expect(window.location.hash).toBe('#/quests');
    expect(useQuestFilters.getState()).toMatchObject({ kappa: true, lk: false, show: 'all', trader: null, q: '' });
    expect(await screen.findByRole('button', { name: /Kappa/, pressed: true })).toBeTruthy();

    // The quest figure in the menu is the list's "To do" figure.
    const todo = within(screen.getByRole('group', { name: 'Visa' })).getByRole('button', { name: /^Att göra/ });
    const badge = screen.getAllByRole('link', { name: /^Quests/ })[0].querySelector('.bdg');
    expect(badge?.textContent).toBe(todo.querySelector('.n')?.textContent);

    // Nothing to build: the hideout figure opens every station.
    act(() => {
      window.location.hash = '#/';
    });
    fireEvent.click(await screen.findByRole('button', { name: /Hideout-nivåer$/ }));
    expect(window.location.hash).toBe('#/hideout');
    expect(useHideoutFilter.getState().status).toBeNull();
  });

  it('keeps what is typed while the search loads, and finds quests by what their objectives say', async () => {
    await open('#/');
    await screen.findByRole('heading', { level: 2, name: /PMC på nivå 1$/ });
    // The keys arrive before React has drawn the search (as when it is still loading): outside act,
    // so the render waits until the test awaits it.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    env.IS_REACT_ACT_ENVIRONMENT = false;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    for (const key of 'bronze') window.dispatchEvent(new KeyboardEvent('keydown', { key }));
    expect(document.querySelector('.pal-in input')).toBeNull();
    env.IS_REACT_ACT_ENVIRONMENT = true;
    const input = (await screen.findByRole('combobox', { name: 'Sök överallt' })) as HTMLInputElement;
    expect(input.value).toBe('bronze');
    const quests = within(screen.getByRole('group', { name: 'Quests' }));
    expect(quests.getByRole('option', { name: /^Checking/ }).textContent).toContain('Find the Bronze pocket watch on Customs');
  });

  it('starts a new season and keeps the old one to bring back', async () => {
    localStorage.removeItem('tarkovfieldbook.archive');
    act(() => {
      useStore.getState().setMode('seasonal');
      useStore.getState().setLevel(30);
      useStore.getState().markTasks({ debut: 'done' });
    });
    await open('#/');
    act(() => useUI.setState({ sheet: 'profile' }));
    const sheet = await screen.findByRole('dialog', { name: 'Din profil' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Börja ny säsong' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Ja, börja om säsongen' }));
    expect(useStore.getState().profiles.seasonal).toMatchObject({ level: 1, tasks: {} });
    expect(within(toasts()).getByText('Ny säsong påbörjad')).toBeTruthy();

    const saved = within(sheet).getByRole('list', { name: 'Sparade säsonger' });
    expect(within(saved).getByText('Nivå 30 · 1 quest klar')).toBeTruthy();
    fireEvent.click(within(saved).getByRole('button', { name: 'Ta tillbaka' }));
    fireEvent.click(within(saved).getByRole('button', { name: 'Ta tillbaka' }));
    expect(useStore.getState().profiles.seasonal).toMatchObject({ level: 30, tasks: { debut: 'done' } });
    expect(useStore.getState().profiles.pvp.tasks).toEqual({});
    localStorage.removeItem('tarkovfieldbook.archive');
  });

  it('reminds now and then to save a copy of the progress', async () => {
    // The last reminder was four weeks ago.
    localStorage.setItem('tarkovfieldbook.backupSnooze', String(Date.parse(`${TODAY}T12:00:00`) - 28 * 86_400_000));
    act(() => useStore.getState().markTasks({ debut: 'done' }));
    await open('#/');
    const nudge = await screen.findByRole('region', { name: 'Spara en kopia av dina framsteg' });
    fireEvent.click(within(nudge).getByRole('button', { name: 'Påminn senare' }));
    expect(screen.queryByRole('region', { name: 'Spara en kopia av dina framsteg' })).toBeNull();
    expect(Number(localStorage.getItem('tarkovfieldbook.backupSnooze'))).toBe(Date.now());
    localStorage.removeItem('tarkovfieldbook.backupSnooze');
  });

  it('shows what is new from the top bar until it has been read', async () => {
    localStorage.removeItem('tarkovfieldbook.news');
    useNews.setState({ unseen: true });
    await open('#/');
    fireEvent.click(await screen.findByRole('button', { name: 'Det här är nytt' }));
    const card = screen.getByRole('dialog', { name: 'Det här är nytt' });
    fireEvent.click(within(card).getByRole('button', { name: 'Stäng' }));
    expect(screen.queryByRole('dialog', { name: 'Det här är nytt' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Det här är nytt' })).toBeNull();
    expect(localStorage.getItem('tarkovfieldbook.news')).toBe('redesign-2026-12');
  });

  it('says when there is no network, and offers to install the app where the browser can', async () => {
    try {
      act(() => usePwa.setState({ offline: true, install: async () => usePwa.setState({ install: null }) }));
      await open('#/');
      expect(await screen.findByText(/^Inget nät: appen visar datan den sparade, från /)).toBeTruthy();
      // On a computer the menu offers it, and the settings do.
      expect(screen.getByRole('button', { name: 'Installera appen' })).toBeTruthy();
      act(() => useUI.setState({ sheet: 'settings' }));
      const sheet = await screen.findByRole('dialog', { name: 'Inställningar' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Installera som app' }));
      await waitFor(() => expect(within(sheet).queryByRole('button', { name: 'Installera som app' })).toBeNull());
      expect(screen.queryByRole('button', { name: 'Installera appen' })).toBeNull();
      // Without the browser's offer, the settings say where the browsers have it.
      expect(within(sheet).getByText(/^Ingen knapp\? I Chrome och Edge finns Installera i adressfältet/)).toBeTruthy();
      act(() => usePwa.setState({ offline: false }));
      expect(screen.queryByText(/^Inget nät/)).toBeNull();
    } finally {
      usePwa.setState({ offline: false, install: null });
    }
  });

  it('offers a newer build while the app is in use, and names the page in the window’s title', async () => {
    try {
      await open('#/map');
      expect(document.title).toBe('Karta · TarkovFieldbook');
      act(() => useUpdates.setState({ next: 'zzzzzzzz' }));
      const banner = (await screen.findByText('Det finns en nyare version av TarkovFieldbook, med den senaste speldatan.')).closest('.banner') as HTMLElement;
      expect(within(banner).getByRole('button', { name: 'Uppdatera' })).toBeTruthy();
      fireEvent.click(within(banner).getByRole('button', { name: 'Senare' }));
      expect(screen.queryByText(/^Det finns en nyare version/)).toBeNull();
      // A build after that one is offered again.
      act(() => useUpdates.setState({ next: 'zzzzzzzzz' }));
      expect(screen.getByText(/^Det finns en nyare version/)).toBeTruthy();
      act(() => {
        window.location.hash = '#/';
      });
      await waitFor(() => expect(document.title).toBe('TarkovFieldbook'));
    } finally {
      act(() => useUpdates.setState({ next: null, dismissed: null }));
    }
  });

  it('looks for new data from the settings', async () => {
    const data = globalThis.fetch;
    let site: string | null = __BUILD_ID__;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).includes('/version.json')) return data(url, init);
        if (site === null) throw new TypeError('Failed to fetch');
        return new Response(JSON.stringify({ build: site }));
      }),
    );
    try {
      await open('#/');
      act(() => useUI.setState({ sheet: 'settings' }));
      const sheet = await screen.findByRole('dialog', { name: 'Inställningar' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Leta efter ny data' }));
      expect(await screen.findByText('Du har den senaste versionen och datan.')).toBeTruthy();
      site = null;
      fireEvent.click(within(sheet).getByRole('button', { name: 'Leta efter ny data' }));
      expect(await screen.findByText('Kunde inte nå sidan just nu. Försök igen senare.')).toBeTruthy();
    } finally {
      vi.stubGlobal('fetch', data);
    }
  });

  it('moves between the settings tabs with the arrow keys', async () => {
    await open('#/');
    act(() => useUI.setState({ sheet: 'profile' }));
    const tabs = await screen.findByRole('tablist', { name: 'Profil och inställningar' });
    fireEvent.keyDown(within(tabs).getByRole('tab', { selected: true }), { key: 'ArrowRight' });
    expect(useUI.getState().sheet).toBe('import');
    expect(document.activeElement?.textContent).toBe('Hämta från spelet');
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    expect(useUI.getState().sheet).toBe('settings');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('settings-tab-settings');
  });
});

describe('quests and planning', () => {
  it('marks a quest as started: a chip on its row, its own tab, and done takes the mark away', async () => {
    act(() => useStore.getState().setLevel(2));
    await open('#/quests/debut');
    const detail = await details('Debut');
    fireEvent.click(within(detail).getByRole('button', { name: 'Pågår', pressed: false }));
    expect(useStore.getState().profiles.pvp.started).toEqual({ debut: true });
    expect(within(toasts()).getByText('Påbörjad: Debut')).toBeTruthy();
    expect(within(detail).getByRole('button', { name: 'Pågår', pressed: true })).toBeTruthy();
    expect(within(row('Debut')).getByText('Pågår')).toBeTruthy();

    show(/^Pågår/);
    expect(listed()).toEqual(['Debut']);

    fireEvent.click(within(row('Debut')).getByRole('checkbox', { name: 'Markera Debut som klar' }));
    expect(useStore.getState().profiles.pvp).toMatchObject({ tasks: { debut: 'done' }, started: {} });
  });

  it('suggests the map worth the most, says why, and puts started quests first', async () => {
    act(() => {
      useStore.getState().setLevel(10);
      useStore.getState().markTasks({ 'gunsmith-mp-133': 'done' });
    });
    await open('#/');
    // Debut on Customs counts for Kappa and opens two quests; Introduction on Woods opens one.
    expect(await screen.findByRole('heading', { level: 3, name: 'Customs' })).toBeTruthy();
    const why = within(screen.getByRole('list', { name: 'Varför den här banan' }));
    expect(why.getByText('1 quest för Kappa')).toBeTruthy();
    expect(why.getByText('öppnar 2 quests till')).toBeTruthy();

    // A started quest counts more than both.
    act(() => useStore.getState().setStarted('introduction', true));
    expect(await screen.findByRole('heading', { level: 3, name: 'Woods' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Varför den här banan' })).getByText('1 påbörjad')).toBeTruthy();

    // The map shows the started quests, and all active ones a tap away.
    act(() => useStore.getState().setStarted('debut', true));
    cleanup();
    await open('#/map/customs');
    const which = await screen.findByRole('group', { name: 'Vilka quests' });
    expect(within(which).getByRole('button', { name: /^Pågår/, pressed: true })).toBeTruthy();
    expect(within(which).getByRole('button', { name: /^Alla aktiva/, pressed: false })).toBeTruthy();
  });

  it('shows what Kappa still needs, and marks its quests from there', async () => {
    await open('#/goals/kappa');
    expect(await screen.findByRole('heading', { level: 2, name: 'Det här saknas för Kappa' })).toBeTruthy();
    expect(screen.getByText('Nivå 40')).toBeTruthy();
    expect(screen.getByText('Prapor LL4')).toBeTruthy();
    expect(screen.getByText('Fence: rykte 3')).toBeTruthy();
    expect(screen.getByText('0 av 6 klara')).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Markera Debut som klar' }));
    expect(useStore.getState().profiles.pvp.tasks).toEqual({ debut: 'done' });
    expect(await screen.findByText('1 av 6 klara')).toBeTruthy();

    // The fixtures have no Lightkeeper quests.
    fireEvent.click(screen.getByRole('tab', { name: /Lightkeeper/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Allt som Lightkeeper kräver är klart' })).toBeTruthy();
    expect(window.location.hash).toBe('#/goals/lightkeeper');

    // The quest list with the Kappa filter says what is left and leads here.
    act(() => useQuestFilters.setState({ kappa: true, show: 'all' }));
    act(() => {
      window.location.hash = '#/quests';
    });
    expect(await screen.findByText('Kvar till Kappa')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Planera/ }).getAttribute('href')).toBe('#/goals/kappa');
  });

  it('counts the skills a hideout level needs once one is entered', async () => {
    act(() => {
      useStore.getState().setStationLevel('generator', 2);
      useStore.getState().setStationLevel('lavatory', 2);
    });
    await open('#/hideout');
    const card = (await screen.findByText('Skills för hideouten')).closest('details') as HTMLElement;
    expect(within(card).getByText('Räknas inte än')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Lavatory/ }).textContent).not.toContain('Kräver Strength');

    fireEvent.click(within(card).getByRole('button', { name: 'En till: Din nivå i Strength' }));
    expect(useStore.getState().profiles.pvp.skills).toEqual({ Strength: 1 });
    expect(within(card).getByText('0 av 2 räcker')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Lavatory/ }).textContent).toContain('Kräver Strength nivå 2');
  });
});

describe('new in the data', () => {
  it('says what the wiki changed in the quests once, and lists it in the settings', async () => {
    const b = await loadBundle('pvp');
    b.data.meta.changes = [
      {
        date: '2026-11-27',
        added: [{ id: 'checking', name: 'Checking' }],
        changed: [{ id: 'debut', name: 'Debut', what: ['objectives', 'level'] }],
        removed: [{ id: 'gone', name: 'Gone Quest' }],
      },
    ];
    try {
      localStorage.removeItem('tarkovfieldbook.changesSeen');
      act(() => useStore.getState().markTasks({ shortage: 'done' }));
      await open('#/');
      const note = await screen.findByRole('region', { name: 'Nytt i datan' });
      expect(note.textContent).toContain('Nya: Checking');
      expect(note.textContent).toContain('Ändrade: Debut (mål, nivå)');
      // A removed quest has no page to go to.
      expect(within(note).getByText('Gone Quest').closest('a')).toBeNull();
      expect(within(note).getByRole('link', { name: 'Debut' }).getAttribute('href')).toBe('#/quests/debut');
      fireEvent.click(within(note).getByRole('button', { name: 'Okej' }));
      expect(screen.queryByRole('region', { name: 'Nytt i datan' })).toBeNull();
      expect(localStorage.getItem('tarkovfieldbook.changesSeen')).toBe('2026-11-27');

      // The settings list the changes, and when what is written by hand was checked.
      act(() => useUI.setState({ sheet: 'settings' }));
      const sheet = await screen.findByRole('dialog', { name: 'Inställningar' });
      fireEvent.click(within(sheet).getByText('Ändringar i questarna de senaste 14 dagarna'));
      expect(within(sheet).getByRole('link', { name: 'Checking' })).toBeTruthy();
      // The patch is the one the story was last checked against, whichever that is.
      expect(within(sheet).getByRole('link', { name: new RegExp(`^Story: .*, patch ${STORY_PATCH.replaceAll('.', '\\.')}$`) })).toBeTruthy();
      expect(within(sheet).getByText(/^Platser i guidernas kartbilder: /)).toBeTruthy();
    } finally {
      delete b.data.meta.changes;
    }
  });
});

describe('progress from the game', () => {
  // Introduction and Textile - Part 1 by the game's ids (src/state/legacy-ids.json).
  const INTRODUCTION = '5d2495a886f77425cd51e403';
  const TEXTILE = '5e383a6386f77465910ce1f3';
  const line = (time: string, text: string) => `2026-11-27 ${time} +01:00|1.0.0.2.42157|Info|${text}`;
  const chat = (time: string, type: number, template: string) =>
    [line(time, 'push-notifications|Got notification | ChatMessageReceived'), '{', '  "message": {', `    "type": ${type},`, `    "templateId": "${template} description"`, '  }', '}'].join('\n');
  const file = (name: string, text: string) => {
    const f = new File([text], name);
    Object.defineProperty(f, 'webkitRelativePath', { value: `Logs/log_2026.11.27_19-00-00/${name}` });
    return f;
  };

  it('reads the log folder: the quests, and the lowest level they give', async () => {
    await open('#/');
    act(() => useUI.setState({ sheet: 'import' }));
    const sheet = await screen.findByRole('dialog', { name: 'Hämta från spelet' });
    const input = sheet.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          file('application_000.log', [line('19:00:00.000', 'application|Session mode: Regular'), line('19:00:01.000', 'application|SelectProfile ProfileId:66aa11bb22cc33dd44ee55ff AccountId:1234567')].join('\n')),
          file('notifications_000.log', [chat('19:10:00.000', 12, INTRODUCTION), chat('19:20:00.000', 10, TEXTILE)].join('\n')),
        ],
      },
    });
    expect(await within(sheet).findByText('Nivå: minst 12 (Textile - Part 1 kräver nivå 12)')).toBeTruthy();
    expect(within(sheet).getByText('Fraktion: syns när du tar en quest som bara BEAR eller USEC får')).toBeTruthy();
    // Textile - Part 1 also needs Ragman LL2.
    expect(within(sheet).getByText('Lojalitet: Ragman LL2')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Uppdatera min profil' }));
    const pvp = useStore.getState().profiles.pvp;
    expect(pvp).toMatchObject({ level: 12, faction: null, traders: { ragman: 2 }, source: 'logs', accountId: '1234567' });
    expect(pvp.tasks.introduction).toBe('done');
    // Textile - Part 1 was started last: it is started, and what it needs first is done.
    expect(pvp.started).toEqual({ 'textile-part-1': true });
    expect(pvp.tasks['textile-part-1']).toBeUndefined();
    expect(toasts().textContent).toContain('PvP: 1 klara, 0 misslyckade och 1 påbörjade i loggen · nivå 12 · Ragman LL2');
  });

  it('knows the quests that the data step found game ids for', async () => {
    await open('#/');
    act(() => useUI.setState({ sheet: 'import' }));
    const sheet = await screen.findByRole('dialog', { name: 'Hämta från spelet' });
    const input = sheet.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          file('application_000.log', [line('19:00:00.000', 'application|Session mode: Regular'), line('19:00:01.000', 'application|SelectProfile ProfileId:66aa11bb22cc33dd44ee55ff AccountId:1234567')].join('\n')),
          // Checking by an id that only the data step's table has (made up for the sample pages), and an id that nothing has.
          file('notifications_000.log', [chat('19:10:00.000', 12, FIXTURE_GAME_TASKS[0].id), chat('19:20:00.000', 12, 'ffffffffffffffffffffffff')].join('\n')),
        ],
      },
    });
    expect(await within(sheet).findByText('1 quest i loggen känns inte igen än. Nya quests känns igen när datan har uppdaterats.')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Uppdatera min profil' }));
    expect(useStore.getState().profiles.pvp.tasks.checking).toBe('done');
  });

  it('raises the level and marks quests while it follows the game', async () => {
    await open('#/');
    const event = (taskId: string, status: 'started' | 'finished') => ({ at: '2026-11-28 19:00:00.000', mode: 'pvp' as const, bsgId: taskId, taskId, status });
    await act(async () => {
      applyLiveEvent(event('textile-part-1', 'started'));
      await loadBundle('pvp');
    });
    expect(useStore.getState().profiles.pvp).toMatchObject({ level: 12, traders: { ragman: 2 }, started: { 'textile-part-1': true } });
    expect(toasts().textContent).toContain('Påbörjad i spelet: Textile - Part 1');
    expect(toasts().textContent).toContain('Nivå 12: Textile - Part 1 kräver det · Ragman LL2: Textile - Part 1 kräver det');

    // A quest that needs less leaves the level as it is.
    await act(async () => {
      applyLiveEvent(event('debut', 'finished'));
      await loadBundle('pvp');
    });
    expect(useStore.getState().profiles.pvp).toMatchObject({ level: 12, tasks: { debut: 'done' } });
    expect(toasts().textContent).toContain('Klar i spelet: Debut');

    // Finishing a started quest takes the started mark away.
    await act(async () => {
      applyLiveEvent(event('textile-part-1', 'finished'));
      await loadBundle('pvp');
    });
    expect(useStore.getState().profiles.pvp).toMatchObject({ tasks: { 'textile-part-1': 'done' }, started: {} });
  });
});

describe('sharing with friends', () => {
  // The browser's WebSocket, put back after a test that talks to the fake server's chat rooms.
  const socket = globalThis.WebSocket;

  it('takes a device link pasted in the app, for when links open in the browser', async () => {
    setSyncServer('https://sync.test');
    try {
      await open('#/');
      act(() => useUI.setState({ sheet: 'sync' }));
      const panel = await screen.findByRole('tabpanel');
      const field = within(panel).getByRole('textbox', { name: 'Klistra in länken från din andra enhet' });
      fireEvent.change(field, { target: { value: `https://nahoy93.github.io/TarkovFieldbook/#/sync/${'i'.repeat(22)}.${'t'.repeat(22)}.${'k'.repeat(43)}` } });
      fireEvent.click(within(field.closest('form') as HTMLElement).getByRole('button', { name: 'Lägg till' }));
      expect(await screen.findByRole('dialog', { name: 'Synka den här enheten' })).toBeTruthy();
    } finally {
      setSyncServer('');
      act(() => useUI.setState({ link: null, sheet: false }));
    }
  });

  it('adds friends from their links, shares back, and shows the quests you have in common', async () => {
    const SYNC = 'https://sync.test';
    const server = fakeServer(SYNC);
    const data = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (String(url).startsWith(SYNC) ? server.fetch(url, init) : data(url, init))));
    vi.stubGlobal('WebSocket', server.WebSocket);
    setSyncServer(SYNC);
    try {
      // Erik has done Checking, so Delivery from the Past is his next quest on Customs; Anna is on Checking, like you.
      const erik = await server.share('Erik', { level: 6, tasks: { debut: 'done', checking: 'done' } });
      const anna = await server.share('Anna', { level: 2, tasks: { debut: 'done' } });
      act(() => {
        useStore.getState().setLevel(2);
        useStore.getState().markTasks({ debut: 'done' });
      });
      await open(`#/friend/${erik.id}.${erik.key}`);
      // The address loses the link at once: it holds the key.
      expect(window.location.hash).toBe('#/');
      const dialog = await screen.findByRole('dialog', { name: 'Lägg till en vän' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Lägg till' }));
      await within(dialog).findByText('Erik är tillagd och syns nu på kartan och översikten.');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Skapa en länk till Erik' }));
      expect(within(dialog).getByText('Skicka den här länken till Erik:')).toBeTruthy();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Visa QR-kod' }));
      expect(within(dialog).getByRole('img', { name: 'QR-kod med länken till Erik' })).toBeTruthy();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Klar' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      // What Erik sees is written to his link a moment later, encrypted.
      const share = useSync.getState().shares[0];
      expect(share.label).toBe('Erik');
      await waitFor(() => expect(server.records.has(share.id)).toBe(true), { timeout: 4000 });
      expect(server.records.get(share.id)?.data).not.toContain('debut');

      // Anna's link, pasted in the settings.
      act(() => useUI.setState({ sheet: 'sync' }));
      const panel = await screen.findByRole('tabpanel');
      expect(within(panel).getByRole('button', { name: 'Slå på synk' })).toBeTruthy();
      const pasted = within(panel).getByRole('textbox', { name: 'Klistra in en länk' }).closest('form') as HTMLElement;
      fireEvent.change(within(pasted).getByRole('textbox'), { target: { value: 'not a link' } });
      fireEvent.click(within(pasted).getByRole('button', { name: 'Lägg till' }));
      expect(within(panel).getByRole('alert').textContent).toBe('Det där är ingen hel länk från TarkovFieldbook.');
      fireEvent.change(within(pasted).getByRole('textbox'), {
        target: { value: `https://nahoy93.github.io/TarkovFieldbook/#/friend/${anna.id}.${anna.key}` },
      });
      fireEvent.click(within(pasted).getByRole('button', { name: 'Lägg till' }));
      const second = await screen.findByRole('dialog', { name: 'Lägg till en vän' });
      fireEvent.click(within(second).getByRole('button', { name: 'Lägg till' }));
      fireEvent.click(await within(second).findByRole('button', { name: 'Inte nu' }));
      const friends = within(panel).getByRole('list', { name: 'Vänner' });
      expect(within(friends).getByText(/^Nivå 6 · 2 quests klara/)).toBeTruthy();
      expect(within(friends).getByText(/^Nivå 2 · 1 quest klar/)).toBeTruthy();
      expect(within(panel).getByRole('list', { name: 'Dela med vänner' }).textContent).toContain('Erik');
      act(() => useUI.setState({ sheet: false }));

      // The overview: the maps where you have quests in common.
      const card = (await screen.findByRole('heading', { name: 'Med vänner' })).closest('section') as HTMLElement;
      expect(within(card).getByRole('link', { name: /^Customs.*1 gemensam quest/ })).toBeTruthy();

      // The map: Checking is Anna's too; Erik's Delivery from the Past is a friends' quest here.
      act(() => {
        window.location.hash = '#/map/customs';
      });
      const map = await screen.findByRole('region', { name: 'Quests på Customs' });
      const checking = within(map).getByRole('button', { name: /^Checking/ });
      expect(checking.textContent).toContain('Också Anna');
      expect(within(map).getByRole('heading', { name: 'Vänners quests här' })).toBeTruthy();
      expect(within(map).getByRole('button', { name: /^Delivery from the Past/ }).textContent).toContain('Erik');
      fireEvent.click(within(within(map).getByRole('group', { name: 'Vilka quests' })).getByRole('button', { name: /^Med vänner/ }));
      expect(within(map).getAllByRole('button', { name: /^Checking/ })).toHaveLength(1);
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon[title="Checking: Tanker Truck"] .fd')).toBeTruthy());
    } finally {
      setSyncServer('');
      vi.stubGlobal('fetch', data);
      vi.stubGlobal('WebSocket', socket);
      act(() => {
        useSync.setState(emptySync(), true);
        useUI.setState({ link: null });
      });
    }
  });

  it('shows where you are by the screenshots of your other device, on its map or one tap away', async () => {
    const SYNC = 'https://sync.test';
    const server = fakeServer(SYNC);
    const data = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (String(url).startsWith(SYNC) ? server.fetch(url, init) : data(url, init))));
    setSyncServer(SYNC);
    // The sample plan of Customs, with a way to place a position on it (pixels are metres).
    const plan = (await loadBundle('pvp')).plans.get('customs')!;
    plan.position = { flip: false, a: 1, b: 0, tx: 0, ty: 0, error: 0 };
    try {
      // This device (a phone, say) syncs; the computer that plays writes where its screenshot puts the player.
      const me = { id: randomText(), token: randomText(24), key: newKey(), version: 0 };
      const spot = await spotOf(me.key);
      const write = async (pos: Partial<SharedPosition> | null) => {
        const full = pos && { mode: 'pvp', x: 100, z: 50, q: [0, 0.70711, 0, 0.70711], at: new Date().toISOString(), ...pos };
        server.records.set(spot.id, { token: spot.token, version: 1, updatedAt: new Date().toISOString(), data: await seal(spot.key, { v: 1, at: new Date().toISOString(), ...(full && { pos: full }) }) });
      };
      /** The page shows again: the position is read at once. */
      const look = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));
      await write({ mapId: 'customs' });
      act(() => useSync.setState({ me, status: 'ok' }));
      await open('#/map/customs');
      expect(await screen.findByText(/^Du, enligt skärmdumpen från .* på din andra enhet$/, undefined, { timeout: 4000 })).toBeTruthy();
      await waitFor(() => expect(document.querySelector('.leaflet-marker-icon.me')).toBeTruthy());

      // The next raid is on Woods: this map no longer shows the player, and Woods is one tap away.
      await write({ mapId: 'woods' });
      look();
      const chip = (await screen.findByText('Du är på Woods, enligt din andra enhet')).closest('.mechip') as HTMLElement;
      expect(within(chip).getByRole('link', { name: 'Öppna kartan' }).getAttribute('href')).toBe('#/map/woods');
      expect(document.querySelector('.leaflet-marker-icon.me')).toBeNull();

      // The raid is over: nothing more is shown.
      await write(null);
      look();
      await waitFor(() => expect(document.querySelector('.mechip')).toBeNull());

      // Turned off under Share and sync: the position is not even read.
      await write({ mapId: 'customs' });
      act(() => useSync.setState({ ownDevices: false }));
      const reads = () => server.fetch.mock.calls.filter(([url]) => String(url).endsWith(spot.id)).length;
      const before = reads();
      look();
      await new Promise((done) => setTimeout(done, 50));
      expect(reads()).toBe(before);
      expect(document.querySelector('.mechip')).toBeNull();
    } finally {
      delete plan.position;
      setSyncServer('');
      vi.stubGlobal('fetch', data);
      act(() => useSync.setState(emptySync(), true));
    }
  });

  it('shows the chat wherever the site has a sync server, and says what it takes to chat', async () => {
    const SYNC = 'https://sync.test';
    const server = fakeServer(SYNC);
    const data = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (String(url).startsWith(SYNC) ? server.fetch(url, init) : data(url, init))));
    vi.stubGlobal('WebSocket', server.WebSocket);
    setSyncServer(SYNC);
    try {
      // No one to chat with yet: the button is there all the same, and the chat says how.
      await open('#/');
      fireEvent.click(await screen.findByRole('button', { name: 'Chatt' }));
      const chat = await screen.findByRole('dialog', { name: 'Chatt' });
      expect(within(chat).getByText('Ingen att chatta med än.')).toBeTruthy();
      expect(within(chat).getByText(/^Chatten är för vänner som delar med varandra\./)).toBeTruthy();
      expect(within(chat).queryByRole('textbox', { name: 'Meddelande' })).toBeNull();

      // It leads to sharing, where Anna's link is pasted: her app has no chat yet, so she is named.
      const anna = await server.share('Anna', { level: 3 });
      fireEvent.click(within(chat).getByRole('button', { name: 'Dela med en vän' }));
      const panel = await screen.findByRole('tabpanel');
      const field = within(panel).getByRole('textbox', { name: 'Klistra in en länk' });
      fireEvent.change(field, { target: { value: `https://nahoy93.github.io/TarkovFieldbook/#/friend/${anna.id}.${anna.key}` } });
      fireEvent.click(within(field.closest('form') as HTMLElement).getByRole('button', { name: 'Lägg till' }));
      const dialog = await screen.findByRole('dialog', { name: 'Lägg till en vän' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Lägg till' }));
      fireEvent.click(await within(dialog).findByRole('button', { name: 'Inte nu' }));
      await waitFor(() => expect(useSync.getState().friends[0]?.data).toBeTruthy());
      act(() => useUI.getState().set({ chat: true }));
      const again = await screen.findByRole('dialog', { name: 'Chatt' });
      expect(within(again).getByText('Anna behöver den senaste versionen av appen för att chatta.')).toBeTruthy();
      expect(within(again).getByText('Ingen att chatta med än.')).toBeTruthy();
      expect(within(again).getByText(/^Chatten är för vänner som delar med varandra\./)).toBeTruthy();
    } finally {
      setSyncServer('');
      vi.stubGlobal('fetch', data);
      vi.stubGlobal('WebSocket', socket);
      act(() => {
        useSync.setState(emptySync(), true);
        useUI.setState({ link: null, chat: false, sheet: false });
      });
    }
  });

  it('chats with friends: reads theirs, says to share first, then sends once the player shares', async () => {
    const SYNC = 'https://sync.test';
    const server = fakeServer(SYNC);
    const data = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (String(url).startsWith(SYNC) ? server.fetch(url, init) : data(url, init))));
    vi.stubGlobal('WebSocket', server.WebSocket);
    setSyncServer(SYNC);
    try {
      // Erik shares with you, with his chat room, where he wrote a moment ago.
      const room = { id: 'r'.repeat(22), key: 'k'.repeat(43) };
      server.claim(room.id, 't'.repeat(24));
      await server.say(room, { v: 1, text: 'Customs i kväll?', n: 'e1' });
      const erik = await server.share('Erik', { level: 6 }, 'pvp', room);
      await open(`#/friend/${erik.id}.${erik.key}`);
      const dialog = await screen.findByRole('dialog', { name: 'Lägg till en vän' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Lägg till' }));
      fireEvent.click(await within(dialog).findByRole('button', { name: 'Inte nu' }));

      // The top bar's chat button counts his message; the chat shows it, and that you share first to write.
      const button = await screen.findByRole('button', { name: 'Chatt, 1 nytt meddelande' });
      fireEvent.click(button);
      const chat = await screen.findByRole('dialog', { name: 'Chatt' });
      expect(await within(chat).findByText('Customs i kväll?')).toBeTruthy();
      expect(within(chat).getByText('Erik')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Chatt' })).toBeTruthy();
      expect(within(chat).queryByRole('textbox', { name: 'Meddelande' })).toBeNull();
      fireEvent.click(within(chat).getByRole('button', { name: 'Dela med en vän' }));
      expect(screen.queryByRole('dialog', { name: 'Chatt' })).toBeNull();
      const panel = await screen.findByRole('tabpanel');
      fireEvent.change(within(panel).getByRole('textbox', { name: 'Vem delar du med?' }), { target: { value: 'Erik' } });
      fireEvent.click(within(panel).getByRole('button', { name: 'Skapa länk' }));
      await waitFor(() => expect(useSync.getState().room).not.toBeNull());
      act(() => useUI.getState().set({ chat: true }));
      expect(useUI.getState().sheet).toBe(false);

      // Written and sent with Enter: shown as yours once the server has it, encrypted there.
      const box = await screen.findByRole('textbox', { name: 'Meddelande' });
      fireEvent.change(box, { target: { value: 'Ja, kl 20' } });
      fireEvent.keyDown(box, { key: 'Enter' });
      expect((box as HTMLTextAreaElement).value).toBe('');
      const mine = () => screen.getByText('Ja, kl 20').closest('li') as HTMLElement;
      expect((await screen.findByText('Ja, kl 20')) && mine().className).toBe('cmsg me wait');
      await waitFor(() => expect(mine().className).toBe('cmsg me'));
      const own = useSync.getState().room!;
      expect(JSON.stringify((server.rooms.get(own.id) as { msgs: unknown[] }).msgs)).not.toContain('kl 20');

      // The Morse code choices are the player's own, kept.
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Chatt' })).getByRole('switch', { name: 'Spela morse i raidläget' }));
      expect(JSON.parse(localStorage.getItem('tarkovfieldbook.chat')!).state).toMatchObject({ morseIn: true, morseRaid: false, morseOut: true });
    } finally {
      setSyncServer('');
      vi.stubGlobal('fetch', data);
      vi.stubGlobal('WebSocket', socket);
      act(() => {
        useSync.setState(emptySync(), true);
        useUI.setState({ link: null, chat: false, sheet: false });
      });
    }
  });

  it('writes in Morse code with keys the player chooses, with the chat closed too, and with the browser add-on', async () => {
    const SYNC = 'https://sync.test';
    const server = fakeServer(SYNC);
    const data = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (String(url).startsWith(SYNC) ? server.fetch(url, init) : data(url, init))));
    vi.stubGlobal('WebSocket', server.WebSocket);
    setSyncServer(SYNC);
    let now = 10_000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    /** A key pressed at `at` for `ms`, where the player is (a text field, or the app). */
    const press = (code: string, at: number, ms = 0, where: Element | Window = window) => {
      now = at;
      fireEvent.keyDown(where, { code, key: code });
      now = at + ms;
      fireEvent.keyUp(where, { code, key: code });
    };
    const keyer = () => document.querySelector<HTMLElement>('.toast.keyer');
    try {
      await open('#/');
      fireEvent.click(await screen.findByRole('button', { name: 'Chatt' }));
      const chat = within(await screen.findByRole('dialog', { name: 'Chatt' }));
      const morseKey = within(chat.getByRole('group', { name: 'Morsetangent' }));
      const sendKey = within(chat.getByRole('group', { name: 'Skicka-tangent' }));

      // A key is chosen by pressing it; Escape leaves it as it was (and the chat open), and one key is not both.
      fireEvent.click(morseKey.getByRole('button', { name: 'Välj tangent' }));
      expect(morseKey.getByRole('status').textContent).toBe('Tryck på en tangent…');
      press('F8', 0, 0, document.activeElement!);
      expect(morseKey.getByText('F8').tagName).toBe('KBD');
      fireEvent.click(sendKey.getByRole('button', { name: 'Välj tangent' }));
      fireEvent.keyDown(document.activeElement!, { code: 'Escape', key: 'Escape' });
      expect(sendKey.getByRole('button', { name: 'Välj tangent' }).getAttribute('aria-pressed')).toBe('false');
      expect(screen.getByRole('dialog', { name: 'Chatt' })).toBeTruthy();
      fireEvent.click(sendKey.getByRole('button', { name: 'Välj tangent' }));
      press('F8', 0);
      expect(await within(toasts()).findByText('Den tangenten används redan till det andra valet.')).toBeTruthy();
      press('F9', 0);
      expect(sendKey.getByText('F9').tagName).toBe('KBD');
      expect(sendKey.getByRole('button', { name: 'Byt' })).toBeTruthy();
      // Slow: a dot is 150 ms. Kept with the keys.
      fireEvent.click(within(chat.getByRole('group', { name: 'Tempo' })).getByRole('button', { name: 'Långsamt' }));
      expect(JSON.parse(localStorage.getItem('tarkovfieldbook.chat')!).state).toMatchObject({
        morseKey: { code: 'F8', label: 'F8' },
        sendKey: { code: 'F9', label: 'F9' },
        wpm: 8,
      });

      // With the chat closed, what is keyed shows above the app: a press of 250 ms is a dot at this speed.
      fireEvent.click(chat.getByRole('button', { name: 'Stäng' }));
      press('F8', 20_000, 250);
      expect(keyer()?.querySelector('code')?.textContent).toBe('.');
      // Sent with the send key, which ends the letter; it stays, with a word, while the player shares with no one.
      press('F9', 21_000);
      expect(await within(toasts()).findByText('Dela med en vän först, så kan du skicka.')).toBeTruthy();
      expect(keyer()?.textContent).toContain('E');
      act(() => useUI.setState({ sheet: 'sync' }));
      const panel = await screen.findByRole('tabpanel');
      fireEvent.change(within(panel).getByRole('textbox', { name: 'Vem delar du med?' }), { target: { value: 'Erik' } });
      fireEvent.click(within(panel).getByRole('button', { name: 'Skapa länk' }));
      await waitFor(() => expect(useSync.getState().room).not.toBeNull());
      act(() => useUI.setState({ sheet: false }));
      // A long press is a dash, and the long pause before it a space.
      press('F8', 30_000, 500);
      expect(keyer()?.querySelector('code')?.textContent).toBe('-');
      press('F9', 31_000);
      await waitFor(() => expect(keyer()).toBeNull());
      act(() => useUI.getState().set({ chat: true }));
      // Shown as the player's once the server has it.
      await waitFor(() => expect(screen.getByText('E T').closest('li')?.className).toBe('cmsg me'));

      // In the chat's box, a key that types nothing keys there too, and a key that types writes.
      const box = screen.getByRole('textbox', { name: 'Meddelande' });
      press('F8', 40_000, 100, box);
      expect(screen.getByRole('dialog', { name: 'Chatt' }).querySelector('.chatwait code')?.textContent).toBe('.');
      // The chat shows it, not the bar above the app.
      expect(keyer()).toBeNull();
      await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe('E'));
      const dialog = within(screen.getByRole('dialog', { name: 'Chatt' }));
      fireEvent.click(within(dialog.getByRole('group', { name: 'Morsetangent' })).getByRole('button', { name: 'Byt' }));
      fireEvent.keyDown(document.activeElement!, { code: 'KeyM', key: 'm' });
      expect(within(dialog.getByRole('group', { name: 'Morsetangent' })).getByText('M').tagName).toBe('KBD');
      expect(fireEvent.keyDown(box, { code: 'KeyM', key: 'm' })).toBe(true);
      expect(fireEvent.keyDown(window, { code: 'KeyM', key: 'm', ctrlKey: true })).toBe(true);
      expect(fireEvent.keyDown(window, { code: 'KeyM', key: 'm' })).toBe(false);
      fireEvent.keyUp(window, { code: 'KeyM', key: 'm', ctrlKey: true });
      expect(useChat.getState().keying).toBe('.');

      // The add-on says it is there, and its keys write with the chat closed too, to send or clear.
      expect(dialog.getByText('Tillägget är inte installerat i den här webbläsaren.')).toBeTruthy();
      const download = dialog.getByRole('link', { name: 'Ladda ner tillägget' });
      expect([download.getAttribute('href'), download.hasAttribute('download')]).toEqual(['/tarkovfieldbook-morse.zip', true]);
      const addon = (type: string, extra = {}) =>
        act(() => void window.dispatchEvent(new MessageEvent('message', { data: { source: ADDON, type, ...extra }, origin: location.origin, source: window })));
      addon('hello', { version: '1.0.0' });
      expect(dialog.getByText('Tillägget är installerat (version 1.0.0).')).toBeTruthy();
      fireEvent.click(dialog.getByRole('button', { name: 'Stäng' }));
      now = 60_000;
      addon('dash');
      expect(keyer()?.textContent).toContain('E');
      expect(keyer()?.querySelector('code')?.textContent).toBe('-');
      fireEvent.click(within(keyer()!).getByRole('button', { name: 'Rensa texten' }));
      expect(keyer()).toBeNull();
      expect(useChat.getState()).toMatchObject({ draft: '', keying: '' });
    } finally {
      clock.mockRestore();
      setSyncServer('');
      vi.stubGlobal('fetch', data);
      vi.stubGlobal('WebSocket', socket);
      act(() => {
        useSync.setState(emptySync(), true);
        useUI.setState({ link: null, chat: false, sheet: false });
        useChatPrefs.setState({ morseKey: null, sendKey: null, wpm: 12 });
        useChat.setState({ draft: '', keying: '', addon: null });
      });
      resetKeyer();
    }
  });
});
