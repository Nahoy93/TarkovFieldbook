import type { ItemRef, MapData, QuestPicture, QuestPin, Task } from '../../data/types.ts';

/** An active quest on one map, with its pins and pictures there. */
export interface QuestOnMap {
  task: Task;
  pins: QuestPin[];
  pictures: QuestPicture[];
}

/**
 * The quests that take you to a map: those the wiki places on it, those with an objective there and
 * those the map's markers give a pin. Pictures of the guide's other maps stay away.
 */
export function questsOnMap(tasks: Task[], mapId: string, extra?: MapData): QuestOnMap[] {
  return tasks.flatMap((task) => {
    const pins = (extra?.pins[task.id] ?? []).filter((p) => p.mapId === mapId);
    const here = task.mapId === mapId || task.objectives.some((o) => o.mapIds.includes(mapId)) || pins.length > 0;
    if (!here) return [];
    const pictures = (extra?.pictures[task.id] ?? []).filter((p) => !p.mapId || p.mapId === mapId);
    return [{ task, pins, pictures }];
  });
}

/** What to bring for these quests on a map: the keys they need, markers and items to plant. */
export function bringList(quests: QuestOnMap[], mapId: string): { item: ItemRef; count: number }[] {
  const out = new Map<string, { item: ItemRef; count: number }>();
  const add = (item: ItemRef, count: number) => {
    const known = out.get(item.id);
    if (known) known.count += count;
    else out.set(item.id, { item, count });
  };
  for (const { task } of quests) {
    for (const group of task.keys) {
      if (group.mapId && group.mapId !== mapId) continue;
      for (const key of group.keys) if (!out.has(key.id)) add(key, 1);
    }
    for (const objective of task.objectives) {
      const here = objective.mapIds.length ? objective.mapIds.includes(mapId) : task.mapId === mapId;
      if (!here || objective.optional) continue;
      if (objective.markerItem) add(objective.markerItem, 1);
      if (objective.type === 'plantItem') for (const item of objective.items ?? []) add(item, objective.count ?? 1);
    }
  }
  return [...out.values()];
}
