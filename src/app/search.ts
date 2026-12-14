/** The text a quest is found by: its name, trader and map, its objectives with their items, and its keys. */
import type { GameData, Objective, Task } from '../data/types.ts';
import { fold } from './model.ts';

const objectiveText = (o: Objective) => `${o.description} ${(o.items ?? []).map((i) => i.name).join(' ')} ${o.questItem?.name ?? ''}`;

const cache = new WeakMap<GameData, Map<string, string>>();

/** Folded search text per quest id, built once per data set. */
export function searchIndex(data: GameData) {
  let index = cache.get(data);
  if (!index) {
    const trader = new Map(data.traders.map((t) => [t.id, t.name]));
    const map = new Map(data.maps.map((m) => [m.id, m.name]));
    index = new Map(
      data.tasks.map((t) => [
        t.id,
        fold(
          [t.name, trader.get(t.traderId), t.mapId && map.get(t.mapId), ...t.objectives.map(objectiveText), ...t.keys.flatMap((k) => k.keys.map((i) => i.name))].join(' '),
        ),
      ]),
    );
    cache.set(data, index);
  }
  return index;
}

/** The first objective whose text holds every word ("dorms" finds "… in Dorms room 214"). */
export const objectiveMatch = (task: Task, words: string[]) =>
  words.length ? task.objectives.find((o) => {
    const text = fold(objectiveText(o));
    return words.every((w) => text.includes(w));
  }) : undefined;
