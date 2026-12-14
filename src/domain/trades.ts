/**
 * Where items are found, and the crafts and trades that make them (public/data/items.json), looked
 * up by item and by station; and whether the player can use a craft or a trade yet.
 */
import type { Barter, Craft, ItemData, TradeUnlock } from '../data/types.ts';
import type { Profile } from '../state/profile.ts';

export interface TradeIndex {
  /** The crafts of each station, by level (the Bitcoin farm's has none: level 0). */
  byStation: Map<string, Craft[]>;
  /** The crafts and the trades that give an item. */
  crafts: Map<string, Craft[]>;
  barters: Map<string, Barter[]>;
}

const indexes = new WeakMap<ItemData, TradeIndex>();

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

export function tradeIndex(data: ItemData): TradeIndex {
  let index = indexes.get(data);
  if (!index) {
    index = { byStation: new Map(), crafts: new Map(), barters: new Map() };
    for (const c of data.crafts) {
      push(index.byStation, c.stationId, c);
      push(index.crafts, c.gives.id, c);
    }
    for (const list of index.byStation.values()) list.sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
    for (const b of data.barters) push(index.barters, b.gives.id, b);
    for (const list of index.barters.values()) list.sort((a, b) => a.level - b.level);
    indexes.set(data, index);
  }
  return index;
}

/** Whether the quests that unlock a craft or trade are done (or accepted, when that is enough). */
export function questsOpen(unlock: TradeUnlock | undefined, profile: Profile): boolean {
  if (!unlock?.taskIds?.length) return true;
  return unlock.taskIds.some((id) => profile.tasks[id] === 'done' || (unlock.status === 'active' && !!profile.started[id]));
}

/** Whether the player can use a craft now: the station built to its level and its quest done. Chapters are not tracked, so they don't hold it back. */
export const canCraft = (c: Craft, profile: Profile) => (profile.hideout[c.stationId] ?? 0) >= (c.level ?? 1) && questsOpen(c.unlock, profile);

/** Whether the player can use a trade now: the trader's loyalty level and its quest. */
export const canBarter = (b: Barter, profile: Profile) => (profile.traders[b.traderId] ?? 1) >= b.level && questsOpen(b.unlock, profile);
