// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { STORAGE_KEY, useStore } from '../state/store.ts';
import { emptySync, SYNC_KEY, useSync } from '../sync/state.ts';
import { followOtherWindows, fromOtherWindow } from './windows.ts';

/** Another window of the app (an installed app, a browser tab) saves this under `key`. */
function otherWindowSaves(key: string, value: unknown) {
  const text = JSON.stringify(value);
  localStorage.setItem(key, text);
  dispatchEvent(new StorageEvent('storage', { key, newValue: text, storageArea: localStorage }));
}

const FRIEND = { id: 'f'.repeat(22), key: 'k'.repeat(43), name: 'Anna', added: '2026-12-14T09:00:00.000Z', color: 2 };

let stop = () => undefined as void;
afterEach(() => {
  stop();
  localStorage.clear();
  useSync.setState(emptySync(), true);
  for (const mode of ['pvp', 'pve', 'seasonal'] as const) useStore.getState().resetProfile(mode);
});

describe('the windows of the app', () => {
  it('read the progress another window saved, as a change that window sends itself', () => {
    stop = followOtherWindows();
    let during: boolean | null = null;
    const unsubscribe = useStore.subscribe(() => (during = fromOtherWindow()));
    const saved = { state: { settings: useStore.getState().settings, profiles: { ...useStore.getState().profiles } }, version: 2 };
    saved.state.profiles.pvp = { ...saved.state.profiles.pvp, level: 31, tasks: { debut: 'done' } };
    otherWindowSaves(STORAGE_KEY, saved);
    unsubscribe();
    expect(useStore.getState().profiles.pvp).toMatchObject({ level: 31, tasks: { debut: 'done' } });
    expect(during).toBe(true);
    expect(fromOtherWindow()).toBe(false);
  });

  it('read a friend another window added', () => {
    stop = followOtherWindows();
    otherWindowSaves(SYNC_KEY, { state: { ...emptySync(), status: undefined, friends: [FRIEND] }, version: 0 });
    expect(useSync.getState().friends.map((f) => f.name)).toEqual(['Anna']);
  });

  it('leave what is saved under other names alone, and stop when asked', () => {
    stop = followOtherWindows();
    otherWindowSaves('tarkovfieldbook.follow', '1');
    expect(useStore.getState().profiles.pvp.level).toBe(1);
    stop();
    otherWindowSaves(SYNC_KEY, { state: { ...emptySync(), status: undefined, friends: [FRIEND] }, version: 0 });
    expect(useSync.getState().friends).toEqual([]);
  });
});
