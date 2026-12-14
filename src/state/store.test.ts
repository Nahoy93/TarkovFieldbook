// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { defaultSettings, emptyProfile } from './profile.ts';
import { STORAGE_KEY, useStore } from './store.ts';

describe('saved progress', () => {
  it('moves progress saved with tarkov.dev ids (version 1) to the wiki ids', async () => {
    const pvp = {
      faction: 'usec',
      level: 20,
      tasks: { '5936d90786f7742b1420ba5b': 'done' },
      hideout: { '5d484fda654e7600681d9315': 2 },
      traders: { '54cb50c76803fa8b248b4571': 3 },
      items: { '544fb45d4bdc2dee738b4568:fir': 2 },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, state: { settings: { lang: 'sv', theme: 'm90', mode: 'pve' }, profiles: { pvp } } }));
    await useStore.persist.rehydrate();

    const { settings, profiles } = useStore.getState();
    // A player from before the introduction existed does not get it.
    expect(settings).toEqual({ lang: 'sv', theme: 'm90', mode: 'pve', quality: 'fast', onboarded: true });
    expect(profiles.pvp).toEqual({
      faction: 'usec',
      level: 20,
      tasks: { debut: 'done' },
      hideout: { workbench: 2 },
      traders: { prapor: 3 },
      items: { 'salewa-first-aid-kit:fir': 2 },
      story: { goal: null, choices: {}, checks: {} },
      objectives: {},
      started: {},
      skills: {},
    });
    expect(profiles.pve).toEqual(emptyProfile());
    // Saved again under the new version, so it is moved only once.
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    expect(saved.version).toBe(2);
    expect(saved.state.profiles.pvp.tasks).toEqual({ debut: 'done' });
  });

  it('keeps version 2 progress as it is', async () => {
    const pvp = { ...emptyProfile(), tasks: { debut: 'done' } };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, state: { settings: { lang: 'en', theme: 'field', mode: 'pvp' }, profiles: { pvp } } }));
    await useStore.persist.rehydrate();
    expect(useStore.getState().profiles.pvp).toEqual(pvp);
  });

  it('shows the introduction to a new player only', async () => {
    localStorage.clear();
    useStore.setState({ settings: defaultSettings() });
    await useStore.persist.rehydrate();
    expect(useStore.getState().settings.onboarded).toBe(false);
  });
});
