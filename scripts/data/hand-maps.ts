/**
 * Maps made by hand, for locations the wiki has no interactive map of (scripts/data/hand-maps.json): a
 * picture of the location's wiki page is the map, and the quests' places on it were set by hand from
 * the quest guides, in the picture's pixels. Such a map is used only while the wiki gives the
 * location no plan of its own, its page still shows the picture under "Maps", and the picture is
 * still the upload the places were measured on. The wiki's own map wins the night it comes. See
 * .10x/adrs/004-a-map-made-by-hand-from-the-wikis-picture.md.
 */
import type { MapData, MapPlan } from '../../src/data/types.ts';
import type { ObjectivePlace, ObjectivePlaces } from './objective-places.ts';
import { fileKey } from './wiki.ts';

/** A place set by hand on the picture: as a place approved by hand, always with its area and its name. */
export type HandPlace = Omit<ObjectivePlace, 'map' | 'r' | 'title'> & { r: number; title: string };

export interface HandMap {
  /** When the map was made (YYYY-MM-DD), for the app to say. */
  made: string;
  /** The picture, as the wiki names the file. */
  picture: string;
  /** The upload the places were measured on: the stamp in the picture's address (see uploadOf). */
  uploaded: string;
  /** The picture's size in pixels, which are the map's units. */
  width: number;
  height: number;
  /** What the picture shows and what it leaves out (English, like the wiki's texts). */
  note?: string;
  /** The places, by quest id. */
  quests: { [quest: string]: HandPlace[] };
}

export interface HandMaps {
  [mapId: string]: HandMap;
}

/** The upload stamp in a wiki picture's address ("…/revision/latest?cb=20261226211740"): a new upload of the file changes it. */
export const uploadOf = (url: string): string => /[?&]cb=(\d+)/.exec(url)?.[1] ?? '';

/**
 * The plan of a location from its map made by hand, while the picture is the one it was made for:
 * the location's page shows it under "Maps" (`pictures`) and its address has the same upload stamp.
 */
export function handPlan(mapId: string, made: HandMap, pictures: { title: string; file: string }[], imageUrl: (file: string) => string | undefined): MapPlan | undefined {
  const shown = pictures.find((p) => fileKey(p.file) === fileKey(made.picture));
  const image = imageUrl(made.picture);
  if (!shown || !image || uploadOf(image) !== made.uploaded) return undefined;
  return { mapId, image, width: made.width, height: made.height, markers: [], hand: { picture: shown.title, made: made.made, ...(made.note ? { note: made.note } : {}) } };
}

/**
 * The places approved by hand (`approved`) with those of the maps made by hand that are in use
 * (`plans`), by quest: for building the pins, and for the checks of the data written by hand.
 */
export function withHandPlaces(approved: ObjectivePlaces, hand: HandMaps, plans: MapPlan[]): ObjectivePlaces {
  const out: ObjectivePlaces = { ...approved };
  for (const [mapId, made] of Object.entries(hand)) {
    if (!plans.some((p) => p.mapId === mapId && p.hand)) continue;
    for (const [quest, places] of Object.entries(made.quests)) out[quest] = [...(out[quest] ?? []), ...places.map((place) => ({ map: mapId, ...place }))];
  }
  return out;
}

/**
 * The maps made by hand that the new data does not use, and why: the wiki has an interactive map of
 * the location now, or the picture is no longer the upload the map was made for.
 */
export function handWarnings(hand: HandMaps, maps: MapData): [title: string, text: string][] {
  const out: [string, string][] = [];
  for (const [mapId, made] of Object.entries(hand)) {
    const plan = maps.plans.find((p) => p.mapId === mapId);
    if (plan?.hand) continue;
    const places = Object.values(made.quests).reduce((n, list) => n + list.length, 0);
    if (plan)
      out.push([
        'Maps made by hand no longer used',
        `${mapId}: the wiki has an interactive map of it now, so the map made by hand from ${made.picture} and its ${places} places are left out. Place the quests on the wiki's map (scripts/guide-places/README.md) and remove the entry from scripts/data/hand-maps.json.`,
      ]);
    else
      out.push([
        'Maps made by hand left out',
        `${mapId}: the wiki no longer shows ${made.picture} as uploaded at ${made.uploaded} on the location's page (it was uploaded anew, or the page dropped it), so the map made by hand from it is left out and its ${places} places are not shown. Look at the picture the page has now and make the map again (scripts/data/hand-maps.json).`,
      ]);
  }
  return out;
}
