import type { ItemRef, MapData, QuestPicture, QuestPin, Task } from '../data/types.ts';

/** Whether a quest's objective is on a map: the maps it names, else the quest's map. */
export const objectiveOn = (task: Task, index: number, mapId: string) => {
  const o = task.objectives[index];
  return o.mapIds.length ? o.mapIds.includes(mapId) : task.mapId === mapId;
};

/** Objectives that send you to a place on the map, where a guide's marked place belongs. */
const PLACE_TYPES = new Set(['visit', 'mark', 'plantItem', 'plantQuestItem', 'findQuestItem']);

/** The objectives a pin is linked to: its own, or those approved by hand for a place several share. */
export const pinObjectives = (pin: QuestPin): number[] => pin.objectives ?? (pin.objective !== undefined ? [pin.objective] : []);

/**
 * The objectives a pin is for: its own (or those approved for it), or for a place marked in a guide
 * picture, the quest's objectives on its map that send you to a place. A key's door is for the quest
 * as a whole.
 */
export function pinChoices(task: Task, pin: QuestPin): number[] {
  if (pin.objectives) return pin.objectives.filter((i) => task.objectives[i]);
  if (pin.objective !== undefined) return task.objectives[pin.objective] ? [pin.objective] : [];
  if (pin.reason !== 'marked') return [];
  return task.objectives.flatMap((o, i) => (!o.optional && PLACE_TYPES.has(o.type) && objectiveOn(task, i, pin.mapId) ? [i] : []));
}

/** A pin is done once every objective it may be for is ticked. */
export const pinDone = (task: Task, pin: QuestPin, ticked: Record<string, true>) => {
  const choices = pinChoices(task, pin);
  return choices.length > 0 && choices.every((i) => !!ticked[task.objectives[i].id]);
};

/** Words that say nothing about which objective a caption is for. */
const PLAIN = new Set(
  'the and with from for into onto marked map maps location locations place places spot spots area areas floor picture image shown highlighted circled here there this that these those near inside next red green'.split(' '),
);
const wordsOf = (text: string, skip: Set<string>) =>
  new Set(
    text
      .toLowerCase()
      .replace(/\(\d+\/\d+\)/g, ' ')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !PLAIN.has(w) && !skip.has(w)),
  );

/**
 * Links the places a guide's pictures mark to the objective they are for: the only objective on the
 * map that sends you to a place, else the one that shares the most words with the picture's caption
 * and guide section ("Med bay in the upper chalet"). A place that could be for several objectives
 * stays unlinked: the map offers all of them (pinChoices).
 */
export function linkPins(task: Task, pins: QuestPin[], pictures: QuestPicture[] = []): QuestPin[] {
  return pins.map((pin) => {
    // Approved by hand: as it is.
    if (pin.objectives) return pin;
    const choices = pin.objective === undefined ? pinChoices(task, pin) : [];
    if (choices.length === 1) return { ...pin, objective: choices[0] };
    if (choices.length < 2) return pin;
    const picture = pictures.find((p) => p.url === pin.image);
    // The map's name is in most objectives ("on Ground Zero"), so it tells them apart from nothing.
    const skip = new Set(pin.mapId.split('-'));
    const said = wordsOf([pin.title, picture?.caption, picture?.section].filter(Boolean).join(' '), skip);
    const scores = choices.map((i) => {
      const words = wordsOf(task.objectives[i].description, skip);
      return [...said].filter((w) => words.has(w)).length;
    });
    const best = Math.max(...scores);
    return best > 0 && scores.indexOf(best) === scores.lastIndexOf(best) ? { ...pin, objective: choices[scores.indexOf(best)] } : pin;
  });
}

/** An active quest on one map, with its pins and pictures there. */
export interface QuestOnMap {
  task: Task;
  pins: QuestPin[];
  pictures: QuestPicture[];
}

/**
 * The quests that take you to a map: those the wiki places on it, those with an objective there and
 * those the map's markers give a pin, with the guides' places linked to their objectives where that
 * is clear. Pictures of the guide's other maps stay away.
 */
export function questsOnMap(tasks: Task[], mapId: string, extra?: MapData): QuestOnMap[] {
  return tasks.flatMap((task) => {
    const all = extra?.pictures[task.id] ?? [];
    const pins = linkPins(
      task,
      (extra?.pins[task.id] ?? []).filter((p) => p.mapId === mapId),
      all,
    );
    const here = task.mapId === mapId || task.objectives.some((o) => o.mapIds.includes(mapId)) || pins.length > 0;
    if (!here) return [];
    const pictures = all.filter((p) => !p.mapId || p.mapId === mapId);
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
