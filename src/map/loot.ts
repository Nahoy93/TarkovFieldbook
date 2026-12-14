/**
 * Which containers and caches on a map may hold the items the player still needs: the places an
 * item's wiki page names (items.json) matched with the types of the map's markers.
 */
import type { MarkerKind } from '../data/types.ts';
import type { ItemNeed } from '../domain/items.ts';
import { boxType } from './layers.ts';

/** Names the item pages and the interactive maps write differently for one place. */
const SAME: [RegExp, string][] = [
  [/^sports? bags?$/, 'sports bag'],
  [/^pc(?: blocks?)?$/, 'pc'],
  [/^(?:plastic )?suitcases?$/, 'suitcase'],
  [/^(?:buried )?barrel cache$/, 'barrel cache'],
];

/**
 * A place an item page names, or the type of a container or cache on a map, as one key: "Weapon box
 * (6x6)" and "Weapon Box" are "weapon box", "Dead Scav" and "Body" are "body".
 */
export function placeKey(name: string): string {
  const type = boxType({ kind: 'container', title: name }).toLowerCase();
  return SAME.find(([re]) => re.test(type))?.[1] ?? type;
}

/** The places a marker is: a container's type, or a cache (Interchange's say not which kind). */
export function markerPlaces(marker: { kind: MarkerKind; title: string }): string[] {
  if (marker.kind === 'container') return [placeKey(marker.title)];
  if (marker.kind !== 'cache') return [];
  const key = placeKey(marker.title);
  return key === 'cache' ? ['barrel cache', 'ground cache'] : [key];
}

/** The needed items each place may hold, by place key: each item once, in the order of the needs. */
export function lootByPlace(needs: ItemNeed[], found: Record<string, string[]>): Map<string, ItemNeed[]> {
  const out = new Map<string, ItemNeed[]>();
  for (const n of needs) {
    for (const key of new Set((found[n.item.id] ?? []).map(placeKey))) {
      const list = out.get(key) ?? [];
      if (!list.some((x) => x.item.id === n.item.id)) list.push(n);
      out.set(key, list);
    }
  }
  return out;
}

/** The needed items a marker may hold: those of each place it is, each item once. */
export function lootAt(marker: { kind: MarkerKind; title: string }, loot: Map<string, ItemNeed[]>): ItemNeed[] {
  const out: ItemNeed[] = [];
  for (const key of markerPlaces(marker)) for (const n of loot.get(key) ?? []) if (!out.some((x) => x.item.id === n.item.id)) out.push(n);
  return out;
}
