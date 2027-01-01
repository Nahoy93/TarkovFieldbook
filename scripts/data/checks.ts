/**
 * Checks of the data written by hand against the new data from the wiki. They warn in the deploy's
 * log; they never stop a deploy.
 */
import type { ChangedQuest, GameData, GameMode, MapData } from '../../src/data/types.ts';
import { candidates } from '../guide-places/pictures.ts';
import type { GuidePlaces } from './build-maps.ts';
import { placesCheck, type ObjectivePlaces } from './objective-places.ts';
import { mapLookup, questName } from './build.ts';
import { fileKey, type WikiBundle } from './wiki.ts';

/** The file name of a wiki picture's address ("…/images/a/ab/Checking_map.png/revision/…" is "Checking map.png"). */
export const pictureFile = (url: string) => decodeURIComponent(/\/images\/[0-9a-f]\/[0-9a-f]{2}\/([^/?]+)/.exec(url)?.[1] ?? '').replace(/_/g, ' ');

const filesOf = (maps: MapData) => new Set(Object.values(maps.pictures).flatMap((list) => list.map((p) => fileKey(pictureFile(p.url)))));

export interface GuideCheck {
  /** Guide pictures that look like a marked map, new since the published data, that have no places. */
  newPictures: { file: string; quests: string[] }[];
  /** Pictures with places that no guide shows any more, since the published data. */
  unused: string[];
  /** Quests whose guide pictures mark places and whose objectives changed. */
  changed: ChangedQuest[];
}

/**
 * The guide places (scripts/data/guide-places.json) next to the new data. Without the published
 * maps nothing is new or gone, so only the changed quests are checked.
 */
export function guideCheck(maps: MapData, modes: GameData[], guide: GuidePlaces, published?: MapData, changed: ChangedQuest[] = []): GuideCheck {
  const before = published ? filesOf(published) : undefined;
  const now = filesOf(maps);
  const newPictures = before
    ? candidates(maps, modes)
        .pictures.filter((p) => {
          const key = fileKey(p.file.replace(/_/g, ' '));
          return !guide[key] && !before.has(key);
        })
        .map((p) => ({ file: p.file.replace(/_/g, ' '), quests: p.quests }))
    : [];
  const unused = before ? Object.keys(guide).filter((key) => !now.has(key) && before.has(key)) : [];
  const marked = new Set(Object.entries(maps.pins).flatMap(([id, pins]) => (pins.some((p) => p.reason === 'marked') ? [id] : [])));
  // Every mode reports the same quest, so each one is listed once.
  const once = new Map(changed.filter((q) => q.what?.includes('objectives') && marked.has(q.id)).map((q) => [q.id, q]));
  return { newPictures, unused, changed: [...once.values()] };
}

const list = (names: string[], max = 10) => names.slice(0, max).join(', ') + (names.length > max ? ` and ${names.length - max} more` : '');

/** The warnings of a check, as titles and texts. */
export function guideWarnings(check: GuideCheck): [title: string, text: string][] {
  const out: [string, string][] = [];
  const how = 'See scripts/guide-places/README.md.';
  if (check.newPictures.length)
    out.push([
      'New guide map pictures without places',
      `${check.newPictures.length} map pictures in quest guides are new and have no places on the map yet: ${list(check.newPictures.map((p) => `${p.file} (${p.quests.join(', ')})`))}. ${how}`,
    ]);
  if (check.unused.length)
    out.push(['Guide places no guide shows', `${check.unused.length} pictures with places are no longer in any quest guide, so their places are not shown: ${list(check.unused)}. ${how}`]);
  if (check.changed.length)
    out.push([
      'Quests with guide places changed',
      `${check.changed.length} quests whose guide pictures mark places have new objectives on the wiki; check that the places still fit: ${list(check.changed.map((q) => q.name))}. ${how}`,
    ]);
  return out;
}

/**
 * The objectives' places approved by hand (scripts/data/objective-places.json) that no longer apply:
 * their quest is gone, the wiki changed an objective they name, or the pin they were approved for
 * moved or went. The others still apply.
 */
export function placesWarnings(places: ObjectivePlaces, modes: GameData[], maps?: MapData): [title: string, text: string][] {
  const quests = new Map<string, string[]>();
  for (const data of modes) for (const task of data.tasks) quests.set(task.id, [...(quests.get(task.id) ?? []), ...task.objectives.map((o) => o.description)]);
  const gone = placesCheck(places, quests, maps?.pins);
  return gone.length
    ? [
        [
          'Approved places that no longer apply',
          `${gone.length} places approved by hand no longer match the wiki (an objective it no longer has as written, or a pin that moved or went), so they are not linked: ${list(gone)}. Review them again (npm run places:review, see scripts/guide-places/README.md).`,
        ],
      ]
    : [];
}

/** Links in a quest's location that are no raid map by nature ("[[Hideout]]", "[[Locations|Any]]"). */
const NO_MAP = /^(?:hideout|locations?|any(?: location)?)$/i;

/**
 * What a patch or a new season brings that needs work by hand or a fix on the wiki: quests on a
 * place that is no map in the data (its location page has no extracts or raid time yet), maps
 * without an interactive map or one made by hand, new maps, and a seasonal mode in which no season runs.
 */
export function patchWarnings(wiki: WikiBundle, snapshots: Map<GameMode, GameData>, maps?: MapData, published: Partial<Record<GameMode, GameData>> = {}): [title: string, text: string][] {
  const out: [string, string][] = [];
  const { mapIdOf } = mapLookup(wiki);
  const places = new Map<string, string[]>();
  for (const quest of wiki.quests.values()) {
    if (quest.removed || quest.arena) continue;
    for (const place of quest.locations) {
      if (NO_MAP.test(place) || mapIdOf(place)) continue;
      places.set(place, [...(places.get(place) ?? []), questName(quest.title)]);
    }
  }
  if (places.size)
    out.push([
      'Quests on places that are no map',
      `${list([...places].map(([place, quests]) => `${place} (${list(quests, 3)})`))}: the quests have no map in the app. The place has no wiki page with extracts or a raid time: a new map whose page is not done yet, or a link to another name for a map.`,
    ]);
  const data = snapshots.get('pvp') ?? [...snapshots.values()][0];
  if (data && maps) {
    const plans = new Set(maps.plans.map((p) => p.mapId));
    const bare = data.maps.filter((m) => !plans.has(m.id)).map((m) => m.name);
    if (bare.length)
      out.push([
        'Maps without an interactive map',
        `${list(bare)}: the app shows the first picture of their wiki page, if there is one, and no markers or places, until the wiki has an interactive map ("Map:" page) or a map is made by hand (scripts/data/hand-maps.json).`,
      ]);
  }
  const before = published.pvp;
  if (data && before) {
    const known = new Set(before.maps.map((m) => m.id));
    const added = data.maps.filter((m) => !known.has(m.id)).map((m) => m.name);
    if (added.length) out.push(['New maps', `${list(added)}: new since the last deploy. Guide places and hidden caches for it are made by hand (scripts/guide-places/README.md).`]);
  }
  const seasonal = snapshots.get('seasonal');
  if (seasonal && !(seasonal.events ?? []).some((e) => e.kind === 'season'))
    out.push(['No season runs', 'In the seasonal mode no season runs today. A season shows once its wiki page says when it started and ends, and lists its quests.']);
  return out;
}
