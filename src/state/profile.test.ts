import { describe, expect, it } from 'vitest';
import { applyPatches, defaultSettings, emptyProfile, exportState, parseImport, sanitizeProfile, sanitizeSettings, undoPatches, type SavedState, type Settings } from './profile.ts';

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
        started: { checking: true, a: true, shootout: 'yes' },
        skills: { Endurance: 3.6, Attention: 80, '<b>': 2, Strength: 0 },
        timers: {
          'build:generator': { level: 2, doneAt: '2026-12-14T12:00:00+01:00', told: 'yes' },
          'craft:booze-generator': { name: `  ${'Moonshine '.repeat(10)}`, doneAt: '2026-12-14T15:30:00Z', told: true },
          'craft:lavatory': { doneAt: 'soon' },
          'build:stash': { doneAt: '2026-12-14T15:30:00Z' },
          'build:vents': { level: 11, doneAt: '2026-12-14T15:30:00Z' },
          'smelt:workbench': { doneAt: '2026-12-14T15:30:00Z' },
          'craft:<b>': { doneAt: '2026-12-14T15:30:00Z' },
        },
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
      // A quest marked done is no longer started.
      started: { checking: true },
      skills: { Endurance: 3, Attention: 51 },
      // A build needs its level; a craft's name is trimmed and cut at 60 characters; times become UTC.
      timers: {
        'build:generator': { level: 2, doneAt: '2026-12-14T11:00:00.000Z' },
        'craft:booze-generator': { name: 'Moonshine '.repeat(6).trim(), doneAt: '2026-12-14T15:30:00.000Z', told: true },
      },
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

describe('undo patches', () => {
  it('put back only what one change touched, keeping later changes', () => {
    const before = { ...emptyProfile(), level: 10, tasks: { debut: 'done' as const }, items: { gp: 2 } };
    const after = { ...before, level: 12, tasks: { ...before.tasks, checking: 'done' as const }, items: {} };
    const patches = undoPatches(before, after);
    // A later change the undo must keep.
    const later = { ...after, tasks: { ...after.tasks, shootout: 'failed' as const }, hideout: { vents: 1 } };
    const undone = applyPatches(later, patches);
    expect(undone.level).toBe(10);
    expect(undone.tasks).toEqual({ debut: 'done', shootout: 'failed' });
    expect(undone.items).toEqual({ gp: 2 });
    expect(undone.hideout).toEqual({ vents: 1 });
  });

  it('give nothing to undo when nothing changed', () => {
    const p = { ...emptyProfile(), faction: 'usec' as const };
    expect(undoPatches(p, { ...p })).toEqual([]);
    expect(applyPatches(p, [])).toBe(p);
  });
});
