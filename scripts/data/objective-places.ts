/**
 * Places of quest objectives approved by hand in the review view (scripts/guide-places/review.ts),
 * kept in scripts/data/objective-places.json by quest id. They say what the words cannot: which of a
 * quest's pins an objective goes to (the door of a key the quest needs, a guide's place that several
 * objectives could be for), and places that no marker or read guide picture gives.
 */
import type { QuestPin } from '../../src/data/types.ts';
import { looseKey } from './wikitext.ts';

export interface ObjectivePlace {
  map: string;
  /** In the map's units. A pin of the quest this near is that place; else the place is added. */
  x: number;
  y: number;
  /** The objectives it is for, by their text on the wiki. */
  objectives: string[];
  /**
   * A place added by hand, where no pin was: the radius of its area, its name and the guide picture
   * that shows it (file name). A place without a radius is a pin's, approved for its objectives.
   */
  r?: number;
  title?: string;
  picture?: string;
  /** Why, for the next review. */
  why: string;
}

export interface ObjectivePlaces {
  [quest: string]: ObjectivePlace[];
}

/** How far a pin may be from an approved place and still be it: markers move a little between wiki edits. */
export const NEAR = 40;

/** Whether a pin is the approved place. */
export const isPlace = (pin: QuestPin, place: ObjectivePlace) => pin.mapId === place.map && Math.hypot(pin.x - place.x, pin.y - place.y) <= Math.max(NEAR, place.r ?? 0);

/** The indices of the objectives an approved place names, by their text; texts no objective has any more are left out. */
export const objectivesOf = (texts: string[], place: ObjectivePlace) =>
  place.objectives.flatMap((text) => {
    const at = texts.findIndex((t) => looseKey(t) === looseKey(text));
    return at >= 0 ? [at] : [];
  });

/**
 * A quest's pins with its approved places: the pin at a place is linked to the place's objectives
 * (one, or several that share it), and a place added by hand that no pin is at is added, from its
 * guide picture if it names one. Places on maps there are not, for objectives the quest no longer
 * has, or for a pin that is gone are left out (`placesCheck` warns about those).
 */
export function applyPlaces(
  objectives: string[],
  pins: QuestPin[],
  places: ObjectivePlace[],
  maps: Set<string>,
  imageOf: (file: string) => string | undefined = () => undefined,
): QuestPin[] {
  const out = pins.map((pin) => ({ ...pin }));
  for (const place of places) {
    const at = objectivesOf(objectives, place);
    if (!at.length || !maps.has(place.map)) continue;
    const link = (pin: QuestPin) => {
      delete pin.objective;
      delete pin.objectives;
      if (at.length === 1) pin.objective = at[0];
      else pin.objectives = at;
    };
    const here = out.filter((pin) => isPlace(pin, place));
    if (here.length) {
      here.forEach(link);
      continue;
    }
    if (!place.r) continue;
    const image = place.picture ? imageOf(place.picture) : undefined;
    const pin: QuestPin = { mapId: place.map, x: place.x, y: place.y, reason: 'marked', title: place.title ?? 'Placed by hand from the guide', r: place.r };
    if (image) pin.image = image;
    link(pin);
    out.push(pin);
  }
  return out;
}

/**
 * Approved places that no longer apply: their quest is gone, an objective they name is, or (with the
 * pins the maps were built with) the pin they were approved for is no longer there.
 */
export function placesCheck(places: ObjectivePlaces, quests: Map<string, string[]>, pins?: Record<string, QuestPin[]>): string[] {
  const out = new Set<string>();
  for (const [id, list] of Object.entries(places)) {
    const texts = quests.get(id);
    if (!texts) {
      out.add(`${id} (no such quest)`);
      continue;
    }
    for (const place of list) {
      for (const text of place.objectives) if (!texts.some((t) => looseKey(t) === looseKey(text))) out.add(`${id}: "${text}"`);
      if (pins && !place.r && !(pins[id] ?? []).some((pin) => isPlace(pin, place))) out.add(`${id}: no pin at ${place.x}, ${place.y} on ${place.map}`);
    }
  }
  return [...out];
}
