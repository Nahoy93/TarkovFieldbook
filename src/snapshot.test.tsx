// @vitest-environment jsdom
import { act, cleanup, configure, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import App from './App.tsx';
import type { Faction, GameData, GameMode, ItemData, MapData } from './data/types.ts';
import { hideoutNeeds, questNeeds } from './domain/items.ts';
import { computeTaskStates } from './domain/quests.ts';
import { setupI18n } from './i18n/index.ts';
import { PAGES } from './app/route.ts';
import { useUI } from './app/ui.tsx';
import { useStore } from './state/store.ts';

/**
 * Checks the snapshots in public/data, whatever built them: live data in the deploy workflow (so a
 * change on the wiki that breaks the site stops the deploy), sample data in CI. Skipped when no
 * snapshot exists yet.
 */

const MODES: GameMode[] = ['pvp', 'pve', 'seasonal'];
const files = import.meta.glob<GameData>('../public/data/*.json', { eager: true, import: 'default' });
const snapshots: Partial<Record<GameMode, GameData>> = Object.fromEntries(
  MODES.map((mode) => [mode, files[`../public/data/${mode}.json`]]).filter(([, data]) => data),
);
const present = MODES.filter((mode) => snapshots[mode]);
const maps = files['../public/data/maps.json'] as unknown as MapData | undefined;
const items = files['../public/data/items.json'] as unknown as ItemData | undefined;

const availableAtStart = (data: GameData, faction: Faction) =>
  [...computeTaskStates(data.tasks, { faction, level: 1, tasks: {} }).values()].filter((s) => s.status === 'available').length;

describe.skipIf(present.length === 0)('data snapshots', () => {
  beforeAll(async () => {
    // The parts the app loads when first needed, loaded first so that a busy machine does not time them out.
    configure({ asyncUtilTimeout: 3000 });
    await Promise.all([
      import('./overlays/Onboarding.tsx'),
      import('./overlays/Palette.tsx'),
      import('./overlays/SettingsSheet.tsx'),
      import('./pages/LMap.tsx'),
      import('./pages/Story.tsx'),
    ]);
    setupI18n('en');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const shared = url.includes('/maps.json') ? maps : url.includes('/items.json') ? items : undefined;
        if (shared || /\/(?:maps|items)\.json/.test(url)) return shared ? new Response(JSON.stringify(shared)) : new Response('', { status: 404 });
        return new Response(JSON.stringify(snapshots[MODES.find((m) => url.includes(`/${m}.json`)) ?? 'pvp']));
      }),
    );
  });

  afterEach(() => {
    cleanup();
    window.location.hash = '';
    useUI.setState({ sheet: false });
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
        withItems: objectives.filter((o) => o.items?.length).length,
        questItems: objectives.filter((o) => o.questItem).length,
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
        itemsToCollect: questNeeds(data.tasks, states, 'remaining').length,
        maps: data.maps.length,
        extracts: data.maps.reduce((n, m) => n + m.extracts.length, 0),
        transits: data.maps.reduce((n, m) => n + m.transits.length, 0),
        bosses: data.maps.reduce((n, m) => n + m.bosses.length, 0),
        mapKeys: data.maps.reduce((n, m) => n + m.keys.length, 0),
        mapPictures: data.maps.reduce((n, m) => n + m.pictures.length, 0),
        items: data.meta.parts.items,
        events: data.events?.map((e) => `${e.name} (${e.taskIds.length})`),
        withTier: data.tasks.filter((t) => t.tier !== undefined).length,
        countersExplained: `${data.tasks.filter((t) => t.progress.some((p) => p.tier)).length} of ${data.tasks.filter((t) => t.progress.some((p) => p.type === 'globalVariable')).length}`,
        maybeAtStart: [...computeTaskStates(data.tasks, { faction: 'usec', level: 1, tasks: {} }).values()].filter((s) => s.status === 'maybe').length,
      })}`,
    );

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

  it.skipIf(!maps)('maps.json: plans, pictures and pins belong to known maps and quests', () => {
    const data = maps as MapData;
    const mapIds = new Set(present.flatMap((mode) => snapshots[mode]!.maps.map((m) => m.id)));
    const taskIds = new Set(present.flatMap((mode) => snapshots[mode]!.tasks.map((t) => t.id)));
    const markers = data.plans.flatMap((p) => p.markers.map((m) => ({ ...m, plan: p })));
    const inside = markers.filter((m) => m.x >= 0 && m.y >= 0 && m.x <= m.plan.width && m.y <= m.plan.height);
    const kinds: Record<string, number> = {};
    for (const m of markers) kinds[m.kind] = (kinds[m.kind] ?? 0) + 1;
    const pinned = Object.keys(data.pins);
    const pictured = Object.keys(data.pictures);
    console.log(
      `maps.json (${data.source}): ${JSON.stringify({
        plans: data.plans.map((p) => `${p.mapId} ${p.width}x${p.height} (${p.markers.length})`),
        kinds,
        markersInside: `${inside.length} of ${markers.length}`,
        withPicture: markers.filter((m) => m.image).length,
        questsWithPictures: pictured.length,
        pictures: Object.values(data.pictures).reduce((n, list) => n + list.length, 0),
        questsWithPins: pinned.length,
        pins: Object.values(data.pins).reduce((n, list) => n + list.length, 0),
      })}`,
    );

    expect(data.plans.length).toBeGreaterThan(0);
    expect(data.plans.map((p) => p.mapId).filter((id) => !mapIds.has(id))).toEqual([]);
    expect(inside.length).toBeGreaterThanOrEqual(markers.length * 0.95);
    expect(Object.values(data.pins).flat().filter((p) => !mapIds.has(p.mapId))).toEqual([]);
    expect(pinned.filter((id) => !taskIds.has(id)).length).toBeLessThanOrEqual(pinned.length * 0.05);
    expect(pictured.filter((id) => !taskIds.has(id)).length).toBeLessThanOrEqual(pictured.length * 0.05);
  });

  it.skipIf(!items)('items.json: crafts and trades name known stations, traders, quests and items', () => {
    const data = items as ItemData;
    const stationIds = new Set(present.flatMap((mode) => snapshots[mode]!.hideout.map((s) => s.id)));
    const traderIds = new Set(present.flatMap((mode) => snapshots[mode]!.traders.map((t) => t.id)));
    const taskIds = new Set(present.flatMap((mode) => snapshots[mode]!.tasks.map((t) => t.id)));
    const trades = [...data.crafts, ...data.barters];
    const quests = trades.flatMap((x) => x.unlock?.taskIds ?? []);
    console.log(
      `items.json (${data.source}): ${JSON.stringify({
        crafts: data.crafts.length,
        barters: data.barters.length,
        itemsWithPlaces: Object.keys(data.found).length,
        items: Object.keys(data.items).length,
        unlockedByQuests: quests.length,
      })}`,
    );

    // A craft at a station the hideout does not list, or a trade with an unknown trader, would never show.
    expect(data.crafts.map((c) => c.stationId).filter((id) => !stationIds.has(id))).toEqual([]);
    expect(data.barters.map((b) => b.traderId).filter((id) => !traderIds.has(id))).toEqual([]);
    expect(trades.flatMap((x) => [x.gives, ...x.needs]).filter((i) => !data.items[i.id])).toEqual([]);
    expect(Object.keys(data.found).filter((id) => !data.items[id])).toEqual([]);
    // The wiki's crafts and trades pages may name a quest by an old name for a while.
    expect(quests.filter((id) => !taskIds.has(id)).length).toBeLessThanOrEqual(Math.max(2, quests.length * 0.05));
  });

  it.each(present)('%s: every page renders', async (mode) => {
    const errors = vi.spyOn(console, 'error');
    act(() => {
      useStore.getState().setLang('en');
      useStore.getState().setOnboarded(true);
      useStore.getState().setMode(mode);
      useStore.getState().setFaction('bear');
      useStore.getState().setLevel(20);
    });

    for (const page of PAGES) {
      window.location.hash = `#/${page}`;
      render(<App />);
      if (page === 'quests') expect(within((await screen.findAllByRole('list', { name: /^Quests from / }))[0]).getAllByRole('link').length).toBeGreaterThan(0);
      else if (page === 'map') expect(await screen.findByRole('region', { name: /^Quests on / })).toBeTruthy();
      else if (page === 'hideout') expect((await screen.findAllByRole('link', { name: /Level \d+ of \d+/ })).length).toBe(snapshots[mode]!.hideout.length);
      else expect(await screen.findByRole('heading', { level: 2 })).toBeTruthy();
      cleanup();
    }

    // The old settings page opens the settings panel, with where the data comes from.
    window.location.hash = '#/settings';
    render(<App />);
    const settings = await screen.findByRole('dialog', { name: 'Settings' });
    expect(await within(settings).findByText(/^\d+ quests, \d+ traders/)).toBeTruthy();
    expect(within(settings).queryByText(/Could not be fetched/)).toBeNull();
    cleanup();
    expect(errors).not.toHaveBeenCalled();

    act(() => useStore.getState().resetProfile(mode));
  });
});
