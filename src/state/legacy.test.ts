import { describe, expect, it } from 'vitest';
import ids from './legacy-ids.json';
import { migrateProfile, migrateState, renameNeedKey } from './legacy.ts';
import { emptyProfile, type SavedState } from './profile.ts';

const DEBUT = '5936d90786f7742b1420ba5b';
const PRAPOR = '54cb50c76803fa8b248b4571';
const WORKBENCH = '5d484fda654e7600681d9315';
const SALEWA = '544fb45d4bdc2dee738b4568';

describe('legacy ids', () => {
  it('cover every trader and hideout station of the tarkov.dev data', () => {
    expect(Object.values(ids.traders)).toEqual(expect.arrayContaining(['prapor', 'therapist', 'fence', 'jaeger', 'lightkeeper', 'ref', 'btr-driver']));
    expect(Object.keys(ids.stations)).toHaveLength(26);
    expect(Object.keys(ids.tasks).length).toBeGreaterThan(450);
  });

  it('rename item need keys, also with alternatives and found in raid', () => {
    const items = { a1: 'zeta', b2: 'alpha' };
    expect(renameNeedKey('a1', items)).toBe('zeta');
    expect(renameNeedKey('a1:fir', items)).toBe('zeta:fir');
    expect(renameNeedKey('any:a1,b2:fir', items)).toBe('any:alpha,zeta:fir');
    expect(renameNeedKey('other', items)).toBe('other');
  });

  it('move a profile to the new ids, keeping what has no new id', () => {
    const migrated = migrateProfile(
      {
        ...emptyProfile(),
        level: 30,
        tasks: { [DEBUT]: 'failed', debut: 'done', gone: 'done' },
        hideout: { [WORKBENCH]: 2 },
        traders: { [PRAPOR]: 3 },
        items: { [SALEWA]: 1, [`${SALEWA}:fir`]: 2 },
      },
      ids,
    );
    expect(migrated).toEqual({
      ...emptyProfile(),
      level: 30,
      tasks: { debut: 'done', gone: 'done' },
      hideout: { workbench: 2 },
      traders: { prapor: 3 },
      items: { 'salewa-first-aid-kit': 1, 'salewa-first-aid-kit:fir': 2 },
    });
  });

  it('migrate every mode of a saved state', async () => {
    const state: SavedState = {
      settings: { lang: 'sv', theme: 'field', mode: 'pve', quality: 'fast', onboarded: true },
      profiles: { pvp: { ...emptyProfile(), tasks: { [DEBUT]: 'done' } }, pve: { ...emptyProfile(), traders: { [PRAPOR]: 2 } }, seasonal: emptyProfile() },
    };
    const migrated = await migrateState(state);
    expect(migrated.settings).toEqual(state.settings);
    expect(migrated.profiles.pvp.tasks).toEqual({ debut: 'done' });
    expect(migrated.profiles.pve.traders).toEqual({ prapor: 2 });
  });
});
