/**
 * The data the site serves now, from the last deploy: read before new data is written, to stop a
 * deploy that would lose much of it, to say what changed since (compare.ts), and to keep the game
 * ids when tarkov.dev cannot be read. A file that cannot be read is left out; the first deploy has
 * none.
 */
import { gameIdTable } from '../../src/data/gameIds.ts';
import type { GameData, GameMode, ItemData, MapData } from '../../src/data/types.ts';

export interface Published {
  snapshots: Partial<Record<GameMode, GameData>>;
  maps?: MapData;
  items?: ItemData;
  gameIds?: Record<string, string>;
}

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const isSnapshot = (value: unknown): value is GameData =>
  isObject(value) && isObject(value.meta) && Array.isArray(value.tasks) && Array.isArray(value.hideout) && Array.isArray(value.maps) && Array.isArray(value.traders);
const isMapData = (value: unknown): value is MapData => isObject(value) && Array.isArray(value.plans) && isObject(value.pictures) && isObject(value.pins);
const isItemData = (value: unknown): value is ItemData =>
  isObject(value) && isObject(value.items) && isObject(value.found) && Array.isArray(value.crafts) && Array.isArray(value.barters);

/** Reads the published files under `base` (the site's data folder). The sample pages' data is no real data to compare with. */
export async function readPublished(base: string, modes: GameMode[], get: (url: string) => Promise<unknown>, log: (line: string) => void): Promise<Published> {
  const root = base.endsWith('/') ? base : `${base}/`;
  const read = async (file: string) => {
    try {
      return await get(`${root}${file}`);
    } catch (error) {
      log(`  could not read the published ${file}: ${errorText(error)}`);
      return undefined;
    }
  };
  const out: Published = { snapshots: {} };
  for (const mode of modes) {
    const data = await read(`${mode}.json`);
    if (isSnapshot(data) && data.meta.source !== 'fixtures') out.snapshots[mode] = data;
  }
  const maps = await read('maps.json');
  if (isMapData(maps) && maps.source !== 'fixtures') out.maps = maps;
  const items = await read('items.json');
  if (isItemData(items) && items.source !== 'fixtures') out.items = items;
  const ids = gameIdTable(await read('game-ids.json'));
  if (ids) out.gameIds = ids;
  return out;
}
