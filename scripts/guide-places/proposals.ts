/**
 * What the review view (review.ts) shows: for each quest and map where an objective that sends you to
 * a place has no place of its own, the quest's pins there with the objectives the words propose for
 * each, and its guide pictures. No file reading here, so tests can use it; review.ts serves it.
 */
import type { GameData, MapData, QuestPicture, QuestPin, Task } from '../../src/data/types.ts';
import { linkPins, objectiveOn, pinChoices, pinObjectives } from '../../src/map/quests.ts';
import { isPlace, objectivesOf, type ObjectivePlace, type ObjectivePlaces } from '../data/objective-places.ts';

/** Objectives that send you to a place on the map (as in src/map/quests.ts). */
const PLACE_TYPES = new Set(['visit', 'mark', 'plantItem', 'plantQuestItem', 'findQuestItem']);

/** Words that tell no objective from another. Ordinals stay: "the second armory". */
const PLAIN = new Set(
  'the and with from for into onto inside near next marked map maps location locations place places spot spots area areas picture image shown highlighted circled here there this that these those red green any locate obtain find stash plant mark check visit install hide inspect leave get'.split(
    ' ',
  ),
);
export const wordsOf = (text: string, skip: Set<string>) =>
  new Set(
    text
      .toLowerCase()
      .replace(/['’]s\b/g, '')
      .replace(/\(\d+\/\d+\)/g, ' ')
      .split(/[^a-z0-9#]+/)
      .filter((w) => w.length > 2 && !PLAIN.has(w) && !skip.has(w)),
  );

export type ObjectiveState = 'own' | 'shared' | 'offered' | 'none';

/** A place approved by hand (scripts/data/objective-places.json), with the objectives it names by index. */
export interface Approved {
  place: ObjectivePlace;
  at: number[];
}

export interface ReviewPin {
  x: number;
  y: number;
  r?: number;
  reason: QuestPin['reason'];
  title: string;
  image?: string;
  /** The objectives the map links it to now (by index), those it offers (a guide's place no words link), and the place approved by hand there. */
  now: number[];
  offers: number[];
  approved?: Approved;
  /** The objectives the words propose (approved or own links stay as they are), and the words they share. */
  proposed: number[];
  words: string[];
}

export interface ReviewCase {
  quest: string;
  name: string;
  wiki?: string;
  map: string;
  /** Every objective of the quest; `state` for those that send you to a place on this map. */
  objectives: { index: number; text: string; type: string; state?: ObjectiveState }[];
  pins: ReviewPin[];
  pictures: QuestPicture[];
  /** Places approved on this map that no pin is at: the data was made before they were approved. */
  loose: Approved[];
}

/**
 * The objectives the words of a pin propose: its title, the captions and sections of the guide
 * pictures that name it or that it comes from, against each objective. The one that shares the most
 * words, or all that share as many.
 */
export function propose(task: Task, pin: QuestPin, choices: number[], pictures: QuestPicture[], skip: Set<string>): { proposed: number[]; words: string[] } {
  const title = pin.title.replace(/\s*\(\d+\/\d+\)$/, '');
  const own = pictures.find((p) => p.url === pin.image);
  const naming = title.length > 3 ? pictures.filter((p) => p.caption?.toLowerCase().includes(title.toLowerCase())) : [];
  const said = wordsOf([title, own?.caption, own?.section, ...naming.flatMap((p) => [p.caption, p.section])].filter(Boolean).join(' '), skip);
  const scored = choices.map((i) => {
    const words = wordsOf(task.objectives[i].description, skip);
    return { i, shared: [...said].filter((w) => words.has(w)) };
  });
  const best = Math.max(0, ...scored.map((s) => s.shared.length));
  if (!best) return { proposed: [], words: [] };
  const top = scored.filter((s) => s.shared.length === best);
  return { proposed: top.map((s) => s.i), words: [...new Set(top.flatMap((s) => s.shared))] };
}

/**
 * The cases to review: a quest (each once, from the first mode that has it) on a map where an
 * objective that sends you to a place has none of its own, and the quest has pins or pictures there.
 * With `all`, also those where each such objective has its place.
 */
export function reviewCases(maps: MapData, modes: GameData[], approved: ObjectivePlaces = {}, all = false): ReviewCase[] {
  const plans = new Set(maps.plans.map((p) => p.mapId));
  const seen = new Set<string>();
  const out: ReviewCase[] = [];
  for (const data of modes)
    for (const task of data.tasks) {
      if (seen.has(task.id)) continue;
      seen.add(task.id);
      const places = task.objectives.flatMap((o, i) => (!o.optional && PLACE_TYPES.has(o.type) ? [i] : []));
      const onMaps = [...new Set(places.flatMap((i) => (task.objectives[i].mapIds.length ? task.objectives[i].mapIds : task.mapId ? [task.mapId] : [])))];
      for (const map of onMaps.filter((m) => plans.has(m))) {
        const guide = maps.pictures[task.id] ?? [];
        const pictures = guide.filter((p) => !p.mapId || p.mapId === map);
        const pins = linkPins(
          task,
          (maps.pins[task.id] ?? []).filter((p) => p.mapId === map),
          guide,
        );
        const here = places.filter((i) => objectiveOn(task, i, map));
        const state = (i: number): ObjectiveState => {
          if (pins.some((p) => p.objective === i)) return 'own';
          if (pins.some((p) => p.objectives?.includes(i))) return 'shared';
          if (pins.some((p) => p.objective === undefined && !p.objectives && pinChoices(task, p).includes(i))) return 'offered';
          return 'none';
        };
        const states = new Map(here.map((i) => [i, state(i)]));
        const texts = task.objectives.map((o) => o.description);
        const fromHand = (approved[task.id] ?? []).filter((place) => place.map === map).map((place): Approved => ({ place, at: objectivesOf(texts, place) }));
        const loose = fromHand.filter(({ place }) => !pins.some((pin) => isPlace(pin, place)));
        if (!all && ![...states.values()].some((s) => s === 'offered' || s === 'none')) continue;
        if (!pins.length && !pictures.length && !loose.length) continue;
        const skip = new Set(map.split('-'));
        out.push({
          quest: task.id,
          name: task.name,
          ...(task.wiki ? { wiki: task.wiki } : {}),
          map,
          objectives: task.objectives.map((o, index) => ({ index, text: o.description, type: o.type, ...(states.has(index) ? { state: states.get(index) } : {}) })),
          pins: pins.map((pin): ReviewPin => {
            const now = pinObjectives(pin);
            const byHand = fromHand.find(({ place }) => isPlace(pin, place));
            // Linked now: as it is. Else what the words say, or for a guide's place what it offers now.
            const said = now.length ? { proposed: now, words: [] } : propose(task, pin, here, guide, skip);
            const { proposed, words } = said.proposed.length || pin.reason !== 'marked' ? said : { proposed: pinChoices(task, pin), words: [] };
            return {
              x: pin.x,
              y: pin.y,
              ...(pin.r ? { r: pin.r } : {}),
              reason: pin.reason,
              title: pin.title,
              ...(pin.image ? { image: pin.image } : {}),
              now,
              offers: pinChoices(task, pin),
              ...(byHand ? { approved: byHand } : {}),
              proposed,
              words,
            };
          }),
          pictures,
          loose,
        });
      }
    }
  return out.sort((a, b) => a.map.localeCompare(b.map) || a.name.localeCompare(b.name));
}
