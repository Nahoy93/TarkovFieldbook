import { describe, expect, it } from 'vitest';
import { buildItemData } from './build-items.ts';
import { buildSnapshot } from './build.ts';
import { fixtureBundle } from './fixtures.ts';
import { fileKey, type WikiBundle } from './wiki.ts';

const TODAY = '2026-11-28';

describe('buildItemData', () => {
  it('gives the crafts and trades the ids the snapshots use: stations, traders, quests and items', async () => {
    const wiki = await fixtureBundle(TODAY);
    const data = buildItemData(wiki, 'fixtures');
    const snapshot = buildSnapshot(wiki, 'pvp', TODAY, 'fixtures');
    expect(data).toMatchObject({ source: 'fixtures', fetchedAt: wiki.fetchedAt });

    expect(data.crafts).toEqual([
      { stationId: 'medstation', level: 1, time: 5400, needs: [{ id: 'gas-analyzer', count: 1 }, { id: 'aramid-fiber-fabric', count: 2 }], gives: { id: 'salewa-first-aid-kit', count: 1 } },
      { stationId: 'workbench', level: 1, time: 2700, needs: [{ id: 'spark-plug', count: 2 }, { id: 'screwdriver', count: 1, tool: true }], gives: { id: 'gas-analyzer', count: 1 } },
      {
        stationId: 'workbench',
        level: 2,
        time: 7200,
        needs: [{ id: 'gas-analyzer', count: 2 }],
        gives: { id: 'ms2000-marker', count: 1 },
        unlock: { taskIds: ['shortage'], status: 'complete' },
        power: true,
      },
    ]);
    expect(data.barters).toEqual([
      { traderId: 'prapor', level: 1, needs: [{ id: 'ms2000-marker', count: 2 }], gives: { id: 'mp-133-12ga-pump-action-shotgun', count: 1 } },
      { traderId: 'therapist', level: 2, needs: [{ id: 'salewa-first-aid-kit', count: 1 }], gives: { id: 'gas-analyzer', count: 1 }, unlock: { taskIds: ['shortage'], status: 'complete' } },
    ]);

    // The ids are those of the snapshot's stations, traders and quests.
    const stations = new Set(snapshot.hideout.map((s) => s.id));
    const traders = new Set(snapshot.traders.map((t) => t.id));
    const tasks = new Set(snapshot.tasks.map((t) => t.id));
    expect(data.crafts.every((c) => stations.has(c.stationId))).toBe(true);
    expect(data.barters.every((b) => traders.has(b.traderId))).toBe(true);
    expect(tasks.has('shortage')).toBe(true);

    // Every item they name has a reference, with the same id and name as in the snapshot.
    const named = [...data.crafts, ...data.barters].flatMap((x) => [x.gives, ...x.needs]);
    expect(named.filter((i) => !data.items[i.id])).toEqual([]);
    const salewa = snapshot.tasks.flatMap((t) => t.objectives).flatMap((o) => o.items ?? []).find((i) => i.id === 'salewa-first-aid-kit');
    expect(salewa && { id: salewa.id, name: salewa.name }).toEqual({ id: 'salewa-first-aid-kit', name: 'Salewa first aid kit' });
    expect(data.items['salewa-first-aid-kit'].name).toBe('Salewa first aid kit');
  });

  it('reads where items are found from their pages', async () => {
    const data = buildItemData(await fixtureBundle(TODAY), 'fixtures');
    expect(data.found).toEqual({
      'gas-analyzer': ['Toolbox', 'Technical supply crate', 'PC block'],
      'salewa-first-aid-kit': ['Medcase', 'Reshala and his guards'],
    });
  });

  it("uses a tool's icon, which has a wrench on it, only for an item no other icon shows", async () => {
    const wiki = await fixtureBundle(TODAY);
    // The sample pages have no Screwdriver page and show it only as a tool.
    expect(buildItemData(wiki).items.screwdriver.icon).toContain('Screwdriver_tool.png');
    // A trade that shows its normal icon wins over the tool's, though the craft comes first.
    const both: WikiBundle = {
      ...wiki,
      barters: [
        ...wiki.barters,
        { trader: 'Prapor', level: 1, needs: [{ title: 'Screwdriver', count: 1, icon: 'Screwdriver icon.png' }], gives: [{ title: 'Spark plug', count: 1 }] },
      ],
      images: new Map([...wiki.images, [fileKey('Screwdriver icon.png'), 'https://static.wikia.nocookie.net/x/images/1/11/Screwdriver_icon.png/revision/latest']]),
    };
    expect(buildItemData(both).items.screwdriver.icon).toContain('Screwdriver_icon.png');
  });
});
