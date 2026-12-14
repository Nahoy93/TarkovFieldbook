import type { HideoutStation, ItemRef, Task } from '../data/types.ts';
import { remainingLevels, type StationLevels } from './hideout.ts';
import { isChosenAway, type TaskState } from './quests.ts';

export type NeedSource =
  | { kind: 'hideout'; stationId: string; level: number; count: number }
  | { kind: 'task'; taskId: string; count: number };

export interface ItemNeed {
  /** Item id, plus ":fir" when it must be found in raid. Collected counts are saved under this key. */
  key: string;
  item: ItemRef;
  /** Other items that also count, for objectives like "hand over any 5 of these". */
  alternatives: ItemRef[];
  foundInRaid: boolean;
  count: number;
  sources: NeedSource[];
}

export type HideoutScope = 'next' | 'all';
export type QuestScope = 'available' | 'remaining';

const CURRENCY = /^(roubles|dollars|euros)$/i;
export const isCurrency = (item: ItemRef) => CURRENCY.test(item.name);

/**
 * Hand-overs that name no item ("any 10 items from the Food category") are needs of their own: the
 * item is the objective's words, under the objective's id.
 */
const TEXT_NEED = 'text:';
export const isTextItem = (item: ItemRef) => item.id.startsWith(TEXT_NEED);

class NeedList {
  private needs = new Map<string, ItemNeed>();

  add(items: ItemRef[], foundInRaid: boolean, count: number, source: NeedSource) {
    const [item, ...alternatives] = items;
    if (!item || count <= 0) return;
    const id = alternatives.length ? `any:${items.map((i) => i.id).sort().join(',')}` : item.id;
    const key = foundInRaid ? `${id}:fir` : id;
    const need = this.needs.get(key);
    if (need) {
      need.count += count;
      need.sources.push(source);
    } else {
      this.needs.set(key, { key, item, alternatives, foundInRaid, count, sources: [source] });
    }
  }

  list(): ItemNeed[] {
    return [...this.needs.values()].sort(
      (a, b) => Number(isCurrency(a.item)) - Number(isCurrency(b.item)) || a.item.name.localeCompare(b.item.name, 'en'),
    );
  }
}

export function hideoutNeeds(stations: HideoutStation[], levels: StationLevels, scope: HideoutScope): ItemNeed[] {
  const needs = new NeedList();
  for (const station of stations) {
    const remaining = remainingLevels(station, levels);
    for (const level of scope === 'next' ? remaining.slice(0, 1) : remaining) {
      for (const req of level.items) {
        needs.add([req.item], req.foundInRaid === true, req.count, {
          kind: 'hideout',
          stationId: station.id,
          level: level.level,
          count: req.count,
        });
      }
    }
  }
  return needs.list();
}

/** Items to hand over, plant or mark with, for quests that are not done or failed and that a choice did not rule out. */
export function questNeeds(tasks: Task[], states: Map<string, TaskState>, scope: QuestScope): ItemNeed[] {
  const needs = new NeedList();
  for (const task of tasks) {
    const state = states.get(task.id);
    const status = state?.status;
    // A quest another choice ruled out needs nothing any more.
    if (!status || status === 'done' || status === 'failed' || isChosenAway(state)) continue;
    if (scope === 'available' && status !== 'available') continue;
    for (const objective of task.objectives) {
      if (objective.optional) continue;
      const source = (count: number): NeedSource => ({ kind: 'task', taskId: task.id, count });
      if ((objective.type === 'giveItem' || objective.type === 'plantItem') && objective.items?.length) {
        const count = objective.count ?? 1;
        needs.add(objective.items, objective.foundInRaid === true, count, source(count));
      } else if (objective.type === 'mark' && objective.markerItem) {
        needs.add([objective.markerItem], false, 1, source(1));
      } else if (objective.type === 'giveItem' && objective.itemText && objective.count) {
        needs.add([{ id: `${TEXT_NEED}${objective.id}`, name: objective.itemText }], objective.foundInRaid === true, objective.count, source(objective.count));
      }
    }
  }
  return needs.list();
}

/** Combines lists, adding up counts for the same key. */
export function combineNeeds(...lists: ItemNeed[][]): ItemNeed[] {
  const needs = new NeedList();
  for (const list of lists) {
    for (const need of list) {
      for (const source of need.sources) {
        needs.add([need.item, ...need.alternatives], need.foundInRaid, source.count, source);
      }
    }
  }
  return needs.list();
}

export interface NeedTotals {
  /** Items still to collect, not counting money. */
  missing: number;
  total: number;
  kinds: number;
}

export function needTotals(needs: ItemNeed[], collected: Record<string, number>): NeedTotals {
  let missing = 0;
  let total = 0;
  let kinds = 0;
  for (const need of needs) {
    if (isCurrency(need.item)) continue;
    kinds += 1;
    total += need.count;
    missing += Math.max(0, need.count - (collected[need.key] ?? 0));
  }
  return { missing, total, kinds };
}
