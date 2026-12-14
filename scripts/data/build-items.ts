/**
 * public/data/items.json, shared by the modes: where items are found (the item pages' "Location"
 * sections) and how they are crafted in the hideout and traded with the traders (the Crafts and
 * Barter trades pages). Stations, traders, quests and items get the ids the snapshots give them.
 */
import type { Barter, Craft, ItemData, ItemRef, TradeItem, TradeUnlock } from '../../src/data/types.ts';
import { itemRefs, slug } from './build.ts';
import { resolveTitle, type WikiBundle } from './wiki.ts';
import type { WikiTradeItem, WikiUnlock } from './wiki-trades.ts';
import { looseKey } from './wikitext.ts';

export function buildItemData(wiki: WikiBundle, source: ItemData['source'] = 'wiki'): ItemData {
  const { item } = itemRefs(wiki);
  const items: Record<string, ItemRef> = {};
  // A tool's icon has a wrench on it: it is used only for an item no other icon shows.
  const toolIcons = new Map<string, string>();
  const ref = (i: WikiTradeItem): TradeItem => {
    const r = item(i.title, i.tool ? undefined : i.icon);
    if (i.tool && i.icon) toolIcons.set(i.title, i.icon);
    items[r.id] ??= r;
    return { id: r.id, count: i.count, ...(i.tool ? { tool: true as const } : {}) };
  };
  const stations = new Map((wiki.hideout?.stations ?? []).map((s) => [looseKey(s.name), s.name]));
  const stationId = (name: string) => slug(stations.get(looseKey(name)) ?? name);
  const traders = new Map(wiki.traders.map((t) => [looseKey(t.title), t.title]));
  const traderId = (name: string) => slug(traders.get(looseKey(name)) ?? name);
  const questId = (name: string) => {
    const key = resolveTitle(wiki.aliases, name);
    return slug(wiki.quests.get(key)?.title ?? name);
  };
  const unlock = (u: WikiUnlock | undefined): TradeUnlock | undefined =>
    u && {
      ...(u.quests ? { taskIds: u.quests.map(questId), status: u.status ?? 'complete' } : {}),
      ...(u.chapter ? { chapter: u.chapter } : {}),
      ...(u.note ? { note: u.note } : {}),
    };

  const crafts: Craft[] = wiki.crafts.map((c) => {
    const u = unlock(c.unlock);
    return {
      stationId: stationId(c.station),
      ...(c.level !== undefined ? { level: c.level } : {}),
      ...(c.time !== undefined ? { time: c.time } : {}),
      needs: c.needs.map(ref),
      gives: ref(c.gives[0]),
      ...(u ? { unlock: u } : {}),
      ...(c.power ? { power: true as const } : {}),
    };
  });
  const barters: Barter[] = wiki.barters.map((b) => {
    const u = unlock(b.unlock);
    return { traderId: traderId(b.trader), level: b.level, needs: b.needs.map(ref), gives: ref(b.gives[0]), ...(u ? { unlock: u } : {}) };
  });
  for (const [title, icon] of toolIcons) item(title, icon);
  const found: Record<string, string[]> = {};
  for (const page of wiki.items.values()) {
    if (!page.found?.length) continue;
    const r = item(page.title);
    items[r.id] ??= r;
    found[r.id] = page.found;
  }
  return { fetchedAt: wiki.fetchedAt, source, items, found, crafts, barters };
}
