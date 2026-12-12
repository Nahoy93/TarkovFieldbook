import { describe, expect, it } from 'vitest';
import { emptyProfile, exportState, parseImport, sanitizeProfile, type SavedState, type Settings } from './profile.ts';

const settings: Settings = { lang: 'sv', theme: 'field', mode: 'pvp' };

describe('sanitizeProfile', () => {
  it('keeps valid values and drops the rest', () => {
    expect(
      sanitizeProfile({
        faction: 'usec',
        level: 120.4,
        tasks: { a: 'done', b: 'failed', c: 'started', d: 1 },
        hideout: { generator: 2.7, broken: 'x', negative: -1 },
        traders: { prapor: 3, therapist: 1, skier: 'x', jaeger: 40 },
        items: { salewa: 3, junk: Number.NaN },
      }),
    ).toEqual({
      faction: 'usec',
      level: 79,
      tasks: { a: 'done', b: 'failed' },
      hideout: { generator: 2 },
      traders: { prapor: 3, jaeger: 10 },
      items: { salewa: 3 },
      story: { goal: null, choices: {}, checks: {} },
    });
    expect(sanitizeProfile('nonsense')).toEqual(emptyProfile());
    expect(sanitizeProfile({ faction: 'scav', level: 0 })).toMatchObject({ faction: null, level: 1 });
  });
});

describe('export and import', () => {
  const state: SavedState = {
    settings: { lang: 'en', theme: 'm90', mode: 'pve' },
    profiles: {
      pvp: { ...emptyProfile(), level: 42, tasks: { debut: 'done' }, traders: { prapor: 2 } },
      pve: emptyProfile(),
      seasonal: { ...emptyProfile(), level: 7, tasks: { 'keep-them-in-line': 'done' } },
    },
  };

  it('round-trips progress for every mode', async () => {
    expect(JSON.parse(exportState(state)).version).toBe(2);
    expect(await parseImport(exportState(state), settings)).toEqual({ ok: true, state });
  });

  it('moves files exported with tarkov.dev ids (version 1) to the wiki ids', async () => {
    const old = { ...JSON.parse(exportState(state)), version: 1 };
    old.profiles.pvp.tasks = { '5936d90786f7742b1420ba5b': 'done' };
    old.profiles.pvp.traders = { '54cb50c76803fa8b248b4571': 2 };
    const result = await parseImport(JSON.stringify(old), settings);
    expect(result.ok && result.state.profiles.pvp).toMatchObject({ level: 42, tasks: { debut: 'done' }, traders: { prapor: 2 } });
  });

  it('rejects files that are not TarkovFieldbook exports', async () => {
    expect(await parseImport('not json', settings)).toEqual({ ok: false, error: 'json' });
    expect(await parseImport('{"profiles":{}}', settings)).toEqual({ ok: false, error: 'format' });
  });

  it('falls back to current settings for invalid ones', async () => {
    const result = await parseImport(
      JSON.stringify({ app: 'tarkovfieldbook', settings: { lang: 'de', theme: 'pink', mode: 'arena' }, profiles: {} }),
      settings,
    );
    expect(result.ok && result.state.settings).toEqual(settings);
  });
});
