// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import type { Faction, GameData, GameMode } from './data/types.ts';
import { hideoutNeeds, questNeeds } from './domain/items.ts';
import { computeTaskStates } from './domain/quests.ts';
import { setupI18n } from './i18n/index.ts';
import { ROUTES } from './app/useHashRoute.ts';
import { useStore } from './state/store.ts';

/**
 * Checks the snapshots in public/data, whatever built them: live data in the deploy workflow (so a
 * change at tarkov.dev that breaks the site stops the deploy), sample data in CI. Skipped when no
 * snapshot exists yet.
 */

const MODES: GameMode[] = ['pvp', 'pve', 'seasonal'];
const files = import.meta.glob<GameData>('../public/data/*.json', { eager: true, import: 'default' });
const snapshots: Partial<Record<GameMode, GameData>> = Object.fromEntries(
  MODES.map((mode) => [mode, files[`../public/data/${mode}.json`]]).filter(([, data]) => data),
);
const present = MODES.filter((mode) => snapshots[mode]);

const availableAtStart = (data: GameData, faction: Faction) =>
  [...computeTaskStates(data.tasks, { faction, level: 1, tasks: {} }).values()].filter((s) => s.status === 'available').length;

describe.skipIf(present.length === 0)('data snapshots', () => {
  beforeAll(() => {
    setupI18n('en');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => new Response(JSON.stringify(snapshots[MODES.find((m) => url.includes(`/${m}.json`)) ?? 'pvp']))),
    );
  });

  afterEach(() => {
    cleanup();
    window.location.hash = '';
    vi.restoreAllMocks();
  });

  it.each(present)('%s: references between records resolve', (mode) => {
    const data = snapshots[mode]!;
    const taskIds = new Set(data.tasks.map((t) => t.id));
    const traderIds = new Set(data.traders.map((t) => t.id));
    const stationIds = new Set(data.hideout.map((s) => s.id));
    const requirements = data.tasks.flatMap((t) => t.requires);
    const unknownRequirements = requirements.filter((r) => !taskIds.has(r.taskId));
    const states = computeTaskStates(data.tasks, { faction: 'usec', level: 79, tasks: {} });

    // One line in the log, to see at a glance what the snapshot holds.
    const objectives = data.tasks.flatMap((t) => t.objectives);
    console.log(
      `${mode} snapshot (${data.meta.source}): ${JSON.stringify({
        tasks: data.tasks.length,
        usec: data.tasks.filter((t) => t.faction === 'usec').length,
        bear: data.tasks.filter((t) => t.faction === 'bear').length,
        kappa: data.tasks.filter((t) => t.kappa).length,
        availableAtLevel1: { usec: availableAtStart(data, 'usec'), bear: availableAtStart(data, 'bear') },
        withKeys: data.tasks.filter((t) => t.keys.length).length,
        objectives: objectives.length,
        withZones: objectives.filter((o) => o.zones?.length).length,
        withLocations: objectives.filter((o) => o.locations?.length).length,
        unknownRequirements: `${unknownRequirements.length} of ${requirements.length}`,
        withTaskPrerequisites: data.tasks.filter((t) => t.requires.length).length,
        withTraderLevel: data.tasks.filter((t) => t.traderRequirements.some((r) => r.type === 'level' && r.value > 1)).length,
        withProgress: data.tasks.filter((t) => t.progress.length).length,
        openAtStart: data.tasks.filter(
          (t) =>
            t.minLevel <= 1 &&
            !t.requires.length &&
            !t.progress.length &&
            !t.traderRequirements.some((r) => r.type === 'level' && r.value > 1),
        ).length,
        hideoutLevels: data.hideout.reduce((n, s) => n + s.levels.length, 0),
        hideoutItems: hideoutNeeds(data.hideout, {}, 'all').length,
        questItems: questNeeds(data.tasks, states, 'remaining').length,
        maps: data.maps.length,
        extracts: data.maps.reduce((n, m) => n + m.extracts.length, 0),
        bosses: data.maps.reduce((n, m) => n + m.bosses.length, 0),
        stashes: data.maps.reduce((n, m) => n + m.stashes.length, 0),
        wiki: data.meta.parts.wiki,
        events: data.events?.map((e) => `${e.name} (${e.taskIds.length})`),
        withTier: data.tasks.filter((t) => t.tier !== undefined).length,
        countersExplained: `${data.tasks.filter((t) => t.progress.some((p) => p.tier)).length} of ${data.tasks.filter((t) => t.progress.some((p) => p.type === 'globalVariable')).length}`,
        questDiffs: data.tasks.filter((t) => t.diffs?.length).length,
        mapDiffs: data.wiki?.maps.length,
        hideoutDiffs: data.wiki?.hideout.length,
      })}`,
    );
    // The wiki is a second source: without it the snapshot still works, so it only shows in the log.
    if (!data.meta.parts.wiki?.startsWith('ok')) console.warn(`${mode}: no wiki part (${data.meta.parts.wiki ?? 'not read'})`);

    expect(data.tasks.filter((t) => !traderIds.has(t.traderId)).map((t) => t.id)).toEqual([]);
    expect(data.hideout.flatMap((s) => s.levels.flatMap((l) => l.stations)).filter((r) => !stationIds.has(r.stationId))).toEqual([]);
    expect(unknownRequirements.length).toBeLessThanOrEqual(requirements.length * 0.05);
    expect(availableAtStart(data, 'usec')).toBeGreaterThan(0);
    expect(availableAtStart(data, 'bear')).toBeGreaterThan(0);
    expect(data.hideout.every((s) => s.levels.length > 0)).toBe(true);
    expect(data.maps.some((m) => m.extracts.length > 0)).toBe(true);
    expect((data.events ?? []).flatMap((e) => e.taskIds).filter((id) => !taskIds.has(id))).toEqual([]);
    if (mode !== 'seasonal') expect(data.events?.some((e) => e.seasonalOnly) ?? false).toBe(false);
  });

  it.each(present)('%s: every page renders', async (mode) => {
    const errors = vi.spyOn(console, 'error');
    act(() => {
      useStore.getState().setLang('en');
      useStore.getState().setMode(mode);
      useStore.getState().setFaction('bear');
      useStore.getState().setLevel(20);
    });

    for (const route of ROUTES) {
      window.location.hash = `#/${route}`;
      render(<App />);
      if (route === 'quests') expect((await screen.findAllByRole('article')).length).toBeGreaterThan(0);
      else expect(await screen.findByRole('heading', { level: 2 })).toBeTruthy();
      if (route === 'settings') {
        expect(await screen.findByText(/^\d+ quests, \d+ traders/)).toBeTruthy();
        expect(screen.queryByText(/Could not be fetched/)).toBeNull();
      }
      cleanup();
    }
    expect(errors).not.toHaveBeenCalled();

    act(() => useStore.getState().resetProfile(mode));
  });
});
