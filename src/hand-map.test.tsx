// @vitest-environment jsdom
/**
 * The app with a map made by hand: a location the wiki has no interactive map of, shown with a
 * picture of its wiki page as the map and the quests' places set by hand (scripts/data/hand-maps.ts).
 * The sample is a bunker with one quest; the real one is End of the Line.
 */
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildMapData } from '../scripts/data/build-maps.ts';
import { buildSnapshot } from '../scripts/data/build.ts';
import { FIXTURE_GUIDE_PLACES } from '../scripts/data/fixtures.ts';
import { BUNKER_TODAY, HAND, bunkerWiki } from '../scripts/data/hand-maps.sample.ts';
import App from './App.tsx';
import { useUI } from './app/ui.tsx';
import { setupI18n } from './i18n/index.ts';
import { MODES } from './state/profile.ts';
import { useStore } from './state/store.ts';

const NOTE = /^The wiki has no interactive map of Bunker yet\. This is its picture “Ingame Map”, with the quests’ places set by hand from the quest guides on .*2027\. The picture shows the laboratory floor only\.$/;

describe('the app with a map made by hand', () => {
  beforeAll(async () => {
    configure({ asyncUtilTimeout: 3000 });
    await Promise.all([import('./overlays/SettingsSheet.tsx'), import('./pages/LMap.tsx')]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${BUNKER_TODAY}T12:00:00`));
    setupI18n('en');
    const wiki = await bunkerWiki();
    const built = new Map(MODES.map((mode) => [mode, buildSnapshot(wiki, mode, BUNKER_TODAY)]));
    const maps = buildMapData(wiki, 'wiki', FIXTURE_GUIDE_PLACES, {}, undefined, {}, HAND);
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

  it('shows the picture as a map like the others, with the quest’s places on it', async () => {
    const errors = vi.spyOn(console, 'error');
    window.location.hash = '#/map/bunker';
    render(<App />);
    // A map with a plan opens on its quests, not on what the wiki says about it.
    const panel = await screen.findByRole('region', { name: 'Quests on Bunker' });
    expect(within(panel).getByRole('tab', { name: /^Quests/, selected: true })).toBeTruthy();
    expect(within(panel).getByText('Server Hunt')).toBeTruthy();
    // The picture of the wiki's page is the map, at its own size.
    await waitFor(() => expect(document.querySelector('img.mbase')?.getAttribute('src')).toMatch(/\/Bunker_Ingame_Map\.png\/revision\/latest\/scale-to-width-down\/2048\?cb=20261226211740$/));
    const pin = await waitFor(() => {
      const found = document.querySelector('.leaflet-marker-icon[title="Server Hunt: Server Room (P1)"]');
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    expect(document.querySelector('.leaflet-marker-icon[title="Server Hunt: Lobby (G1)"]')).toBeTruthy();
    // A place opens with its name, its objective and the guide picture that shows it.
    fireEvent.click(pin);
    const card = await screen.findByRole('region', { name: 'Server Room (P1)' });
    expect(within(card).getByText('Objective 1 of 3')).toBeTruthy();
    // How the place was found: set by hand from the guide's words, not read from a mark in a guide picture.
    expect(within(card).getByText('set by hand from the quest guide')).toBeTruthy();
    expect(within(card).queryByText('marked in the guide picture')).toBeNull();
    expect(within(card).getByRole('img', { name: 'Server Room (P1)' }).getAttribute('src')).toMatch(/\/Bunker_Server_Room\.png\/revision\/latest\/scale-to-width-down\/480$/);
    expect(errors).not.toHaveBeenCalled();
  });

  it('says beside the map what it is: the wiki’s picture with places set by hand, and what the picture leaves out', async () => {
    window.location.hash = '#/map/bunker';
    render(<App />);
    const panel = await screen.findByRole('region', { name: 'Quests on Bunker' });
    // Among the layers, in place of the line on how the pins of the wiki's own maps are found.
    fireEvent.click(await screen.findByRole('button', { name: 'Layers' }));
    expect(screen.getByText((_, node) => node?.tagName === 'P' && NOTE.test(node.textContent ?? ''))).toBeTruthy();
    expect(screen.queryByText(/^Pins mark the doors, keys, bosses and extracts/)).toBeNull();
    // And with what the wiki says about the map, where no link leads to an interactive map.
    fireEvent.click(within(panel).getByRole('tab', { name: 'About' }));
    expect(within(panel).getByText((_, node) => node?.tagName === 'P' && NOTE.test(node.textContent ?? ''))).toBeTruthy();
    expect(within(panel).queryByRole('link', { name: /Interactive map/ })).toBeNull();
  });

  it('keeps the wording of the pins for a map of the wiki’s own', async () => {
    // The sample quest on Customs opens at level 2, after Debut.
    act(() => {
      useStore.getState().setLevel(2);
      useStore.getState().markTasks({ debut: 'done' });
    });
    window.location.hash = '#/map/customs';
    render(<App />);
    await screen.findByRole('region', { name: 'Quests on Customs' });
    fireEvent.click(await screen.findByRole('button', { name: 'Layers' }));
    expect(screen.getByText(/^Pins mark the doors, keys, bosses and extracts/)).toBeTruthy();
    expect(screen.queryByText(/set by hand from the quest guides/)).toBeNull();
    // And a place that a guide picture marks goes on saying so.
    const pin = await waitFor(() => {
      const found = document.querySelector('.leaflet-marker-icon[title="Checking: Truck location marked on map"]');
      expect(found).toBeTruthy();
      return found as HTMLElement;
    });
    fireEvent.click(pin);
    const card = await screen.findByRole('region', { name: 'Truck location marked on map' });
    expect(within(card).getByText('marked in the guide picture')).toBeTruthy();
  });

  it('lists the map in the settings, with the other data written by hand and the day it was made', async () => {
    window.location.hash = '#/';
    render(<App />);
    await screen.findByRole('heading', { level: 2 });
    act(() => useUI.setState({ sheet: 'settings' }));
    const sheet = await screen.findByRole('dialog', { name: 'Settings' });
    expect(within(sheet).getByText(/^The map of Bunker: .*2027$/)).toBeTruthy();
  });
});
