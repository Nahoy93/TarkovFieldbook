import { describe, expect, it } from 'vitest';
import { defaultSettings, emptyProfile, exportState, parseImport, sanitizeProfile, sanitizeSettings, type SavedState, type Settings } from './profile.ts';

const settings: Settings = { lang: 'sv', theme: 'field', mode: 'pvp', quality: 'fast', onboarded: true };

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
        objectives: { 'debut-1': true, 'debut-2': false, '<script>': true },
        source: 'logs',
        accountId: '1234567',
      }),
    ).toEqual({
      faction: 'usec',
      level: 79,
      tasks: { a: 'done', b: 'failed' },
      hideout: { generator: 2 },
      traders: { prapor: 3, jaeger: 10 },
      items: { salewa: 3 },
      story: { goal: null, choices: {}, checks: {} },
      objectives: { 'debut-1': true },
      source: 'logs',
      accountId: '1234567',
    });
    expect(sanitizeProfile({ source: 'tarkov.dev', accountId: 'abc' })).toEqual(emptyProfile());
    expect(sanitizeProfile('nonsense')).toEqual(emptyProfile());
    expect(sanitizeProfile({ faction: 'scav', level: 0 })).toMatchObject({ faction: null, level: 1 });
  });
});

describe('sanitizeSettings', () => {
  it('counts settings saved before the introduction existed as a player who has seen it', () => {
    expect(sanitizeSettings({ lang: 'en', theme: 'm90', mode: 'pve' }, defaultSettings())).toMatchObject({ lang: 'en', quality: 'fast', onboarded: true });
    expect(sanitizeSettings(undefined, defaultSettings()).onboarded).toBe(false);
    expect(sanitizeSettings({ onboarded: false, quality: 'huge' }, settings)).toMatchObject({ onboarded: false, quality: 'fast' });
  });
});

describe('export and import', () => {
  const state: SavedState = {
    settings: { lang: 'en', theme: 'm90', mode: 'pve', quality: 'sharp', onboarded: true },
    profiles: {
      pvp: { ...emptyProfile(), level: 42, tasks: { debut: 'done' }, traders: { prapor: 2 }, objectives: { 'checking-1': true } },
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
