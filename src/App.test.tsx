// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fixtureData } from '../scripts/data/fixtures.ts';
import App from './App.tsx';
import { setupI18n } from './i18n/index.ts';
import { useStore } from './state/store.ts';

beforeAll(() => {
  setupI18n('sv');
  useStore.getState().setLang('sv');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => new Response(JSON.stringify(fixtureData(url.includes('pve') ? 'pve' : 'pvp')))),
  );
});

afterEach(() => {
  cleanup();
  window.location.hash = '';
  act(() => {
    useStore.getState().resetProfile('pvp');
    useStore.getState().resetProfile('pve');
    useStore.getState().setMode('pvp');
    useStore.getState().setLang('sv');
  });
});

const card = (name: string) => screen.getByRole('article', { name });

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

  it('unlocks quests by trader level and lists quests that wait for more trader tasks', async () => {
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

    // Operation Aquarius waits for more Therapist tasks: not in the available list, but pointed to.
    expect(screen.queryByRole('article', { name: 'Operation Aquarius - Part 1' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Visa dem' }));
    const aquarius = await screen.findByRole('article', { name: 'Operation Aquarius - Part 1' });
    expect(within(aquarius).getByText('Kanske tillgänglig')).toBeTruthy();
    expect(within(aquarius).getByText('Fler klarade uppdrag hos Therapist')).toBeTruthy();
  });
});
