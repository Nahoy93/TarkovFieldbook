/**
 * Builds public/data/maps.json from the Escape from Tarkov Wiki: the wiki's interactive maps
 * (picture, size and markers), the pictures of the quests' guides, and the places of quests that the
 * markers show. Pure, like build.ts; the same file serves every game mode.
 *
 * The wiki marks no quest objectives on its maps. A quest gets a pin where an objective, or a key
 * the quest needs, leads to a marker: the door its key opens, where the key lies, where the boss or
 * enemies to kill spawn, the extract, transit, switch or item it names. Many guides also have a map
 * picture with the place marked: scripts/data/guide-places.json has those places on the interactive
 * map (see markedPins). Which pin an objective goes to where the words do not say, and places no
 * marker or picture gives, were approved by hand (scripts/data/objective-places.json, see
 * applyPlaces). Hidden caches that only another map of the wiki shows come from
 * scripts/data/cache-places.json (see addCaches), and where cultists appear from
 * scripts/data/cultist-areas.json (see addCultists). A location the wiki has no interactive map of
 * can have a map made by hand from a picture of its page (scripts/data/hand-maps.json, see
 * hand-maps.ts).
 */
import type { CultistArea, MapData, MapMarker, MapPlan, MapPosition, MarkerKind, QuestPicture, QuestPin } from '../../src/data/types.ts';
import { isKeyItem, mapLookup, objectiveType, questName, slug } from './build.ts';
import { handPlan, withHandPlaces, type HandMaps } from './hand-maps.ts';
import { applyPlaces, type ObjectivePlaces } from './objective-places.ts';
import type { WikiQuest } from './wiki-pages.ts';
import { sameName, type WikiMarker } from './wiki-places.ts';
import { WIKI_BASE, fileKey, resolveTitle, type WikiBundle } from './wiki.ts';
import { looseKey, pageUrl, titleKey } from './wikitext.ts';

/** A marker as the map data has it, with the page links the pins are found through. */
interface Placed extends MapMarker {
  mapId: string;
  links: string[];
}

const FIND = /^(?:locate and )?(?:find|obtain|get|pick up|retrieve|acquire)\b/i;
const KILL = /\b(?:eliminate|kill|neutrali[sz]e)\b/i;
const NO_KILL = /\b(?:must not|do not|don't|without|never)\s+(?:\w+\s+)?(?:eliminat|kill|neutrali)/i;
const EXIT = /\b(?:extract|exit|leave)\b/i;
const EXITS = new Set<MarkerKind>(['exit', 'scavExit', 'sharedExit', 'transit']);
const ENEMIES = new Set<MarkerKind>(['cultist', 'raider', 'sniper']);

/**
 * The places the quests' guide pictures mark, by picture (`fileKey` of its name): the map the picture
 * shows and each mark's centre and radius in that map's units. Made by matching the pictures with the
 * interactive maps' pictures and reading their red rings and spots (scripts/data/guide-places.json).
 */
export interface GuidePlaces {
  [file: string]: { map: string; places: [x: number, y: number, r: number][] };
}

/** Whether a text names something: its words in a row, apart from case and punctuation. */
export const mentions = (text: string, name: string) => {
  const words = looseKey(name);
  return words.length > 2 && ` ${looseKey(text)} `.includes(` ${words} `);
};

const NEAR = /\b(?:near|next to|behind|beside|by|opposite|across from|past|between|around)(?: the)? $/;
const PHRASE_END = /^ (?:(?:and|at|by|for|from|in|inside|near|of|on|or|then|to|with)\b|$)/;

/**
 * Whether a text names a place as where to go: "gain access to dorm room 214 on Customs", not "the
 * server room near the weapon testing area", "the Cardinal apartment complex" (the name goes on) or
 * the Portable bunkhouse key (a key's name, in `keys`, is no place).
 */
export function namesPlace(text: string, name: string, keys: string[] = []): boolean {
  const words = looseKey(name);
  if (words.length < 3) return false;
  let loose = ` ${looseKey(text)} `;
  for (const key of keys) loose = loose.split(` ${looseKey(key)} `).join(' , ');
  for (let at = loose.indexOf(` ${words} `); at >= 0; at = loose.indexOf(` ${words} `, at + 1)) {
    if (!NEAR.test(loose.slice(0, at + 1)) && PHRASE_END.test(loose.slice(at + words.length + 1))) return true;
  }
  return false;
}

/**
 * Whether an objective goes to a transit marker ("Transit to Lighthouse" on Woods): "use the transit
 * from Woods to Lighthouse", "mark the transit to Lighthouse on Woods", "at the Lighthouse transit".
 */
export function usesTransit(text: string, marker: { mapId: string; title: string }, mapIdOf: (name: string) => string | undefined): boolean {
  const to = looseKey(marker.title).replace(/^transit to /, '');
  const loose = ` ${looseKey(text)} `;
  const from = / transit from (.+?) to /.exec(loose)?.[1];
  if (from && mapIdOf(from) !== marker.mapId) return false;
  return loose.includes(` transit to ${to} `) || (!!from && loose.includes(` transit from ${from} to ${to} `)) || loose.includes(` ${to} transit `);
}

const SMALL = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with']);
/** Words of door names that tell no door from another by themselves. */
const PLAIN = new Set(['area', 'building', 'door', 'doors', 'entrance', 'exit', 'floor', 'gate', 'hall', 'hallway', 'key', 'office', 'room', 'rooms']);
const nameWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/['’]s\b/g, '')
    .split(/[^\p{L}\p{N}#]+/u)
    .filter((w) => w && !SMALL.has(w));

/**
 * Of the doors a key opens, those that the first text naming any of them names the most words of,
 * apart from the key's own name; all of them when no text names one. "The locked room in the office
 * hallway" is the Locked Room, not the other doors of the Factory emergency exit key.
 */
export function namedDoors<T extends { title: string }>(doors: T[], texts: (string | undefined)[], key = ''): T[] {
  if (doors.length < 2) return doors;
  const own = new Set(nameWords(key));
  for (const text of texts) {
    const said = new Set(nameWords(text ?? '').filter((w) => !own.has(w)));
    const score = (door: T) => {
      const hits = nameWords(door.title).filter((w) => said.has(w));
      return hits.some((w) => !PLAIN.has(w)) ? hits.length : 0;
    };
    const best = Math.max(...doors.map(score));
    if (best > 0) return doors.filter((door) => score(door) === best);
  }
  return doors;
}

/**
 * Hidden caches that the wiki shows outside its interactive maps, by map: their places in the
 * interactive map's units (scripts/data/cache-places.json). No places: the wiki lists caches on the
 * map but marks them on no map.
 */
export interface CachePlaces {
  /** `checked`: when the places were last compared with their source (YYYY-MM-DD). */
  [mapId: string]: { places: [x: number, y: number][]; checked?: string };
}

export const CACHE_TEXT = 'Marked on the wiki’s map by re3mr. Only some of these caches appear in each raid.';

/** Adds those caches to the maps whose interactive map marks none, or notes that none are marked. */
export function addCaches(plans: MapPlan[], caches: CachePlaces): void {
  for (const plan of plans) {
    const extra = caches[plan.mapId];
    if (!extra || plan.markers.some((m) => m.kind === 'cache')) continue;
    if (!extra.places.length) plan.cachesUnmarked = true;
    for (const [x, y] of extra.places) plan.markers.push({ kind: 'cache', x: Math.round(x), y: Math.round(y), title: 'Cache', text: CACHE_TEXT });
  }
}

/**
 * How a position in the game becomes a point on each map's picture (scripts/data/map-positions.json),
 * with the picture and size it was made for.
 */
export interface MapPositions {
  [mapId: string]: MapPosition & { picture: string; width: number; height: number };
}

/** The file name of a wiki picture's address, as the wiki writes it ("…/a4/Customs_Map.png/revision/…" is "Customs Map.png"). */
const fileName = (url: string) => decodeURIComponent(url.replace(/\/revision\/.*$/, '').replace(/[?#].*$/, '').replace(/^.*\//, '')).replace(/_/g, ' ');

/**
 * Gives each map its position transform when it was made for the picture the wiki uses now. Returns
 * the maps whose picture changed since: they show no position until they are made again.
 */
export function addPositions(plans: MapPlan[], positions: MapPositions): string[] {
  const changed: string[] = [];
  for (const plan of plans) {
    const p = positions[plan.mapId];
    if (!p) continue;
    if (fileName(plan.image) !== p.picture || plan.width !== p.width || plan.height !== p.height) {
      changed.push(plan.mapId);
      continue;
    }
    plan.position = { flip: p.flip, a: p.a, b: p.b, tx: p.tx, ty: p.ty, error: p.error };
  }
  return changed;
}

/**
 * Where cultists appear, by map, from the wiki's page Cultists (scripts/data/cultist-areas.json). A
 * map's areas are in the units of the picture and size given; a map without areas has them anywhere.
 */
export interface CultistFile {
  when: string;
  maps: {
    [mapId: string]: {
      text: string;
      areas: CultistArea[];
      /** The interactive map's picture the areas were placed on (as the wiki names it), and its size. */
      picture?: string;
      width?: number;
      height?: number;
      /** The page's picture that marks the areas. */
      from?: string;
    };
  };
}

/**
 * Gives each map where its cultists appear. The areas are kept only for the picture they were placed
 * on. Returns the maps whose picture changed since: they keep the text, without their areas.
 */
export function addCultists(plans: MapPlan[], file: CultistFile): string[] {
  const changed: string[] = [];
  for (const plan of plans) {
    const c = file.maps[plan.mapId];
    if (!c) continue;
    const fits = !c.areas.length || (fileName(plan.image) === c.picture && plan.width === c.width && plan.height === c.height);
    if (!fits) changed.push(plan.mapId);
    plan.cultists = {
      text: c.text,
      when: file.when,
      areas: fits ? c.areas.map(({ x, y, r, title }) => ({ x: Math.round(x), y: Math.round(y), r: Math.round(r), title })) : [],
      ...(fits && c.from ? { picture: c.from } : {}),
    };
  }
  return changed;
}

/**
 * `guideChecked`: when the guide places were last made (guide-places.json's "made"). `places`: the
 * objectives' places approved by hand (objective-places.json). `hand`: the maps made by hand
 * (hand-maps.json).
 */
export function buildMapData(
  wiki: WikiBundle,
  source: MapData['source'] = 'wiki',
  guide: GuidePlaces = {},
  caches: CachePlaces = {},
  guideChecked?: string,
  places: ObjectivePlaces = {},
  hand: HandMaps = {},
): MapData {
  const title = (t: string) => resolveTitle(wiki.aliases, t);
  const imageUrl = (file?: string) => (file ? wiki.images.get(fileKey(file)) : undefined);
  const { locations, mapIdOf } = mapLookup(wiki);

  // 1. The maps with an interactive map and its picture; without one, the map made by hand while it fits.
  const plans: MapPlan[] = [];
  const placed: Placed[] = [];
  for (const location of locations) {
    const mapId = slug(location.title);
    const interactive = wiki.interactiveMaps.get(titleKey(location.title));
    const image = imageUrl(interactive?.image);
    if (!interactive || !image || !interactive.width || !interactive.height) {
      const made = hand[mapId] && handPlan(mapId, hand[mapId], location.pictures, imageUrl);
      if (made) plans.push(made);
      continue;
    }
    // The location page tells which extracts both PMCs and Scavs can use.
    const kind = (marker: WikiMarker): MarkerKind => {
      if (marker.kind !== 'exit' && marker.kind !== 'scavExit') return marker.kind;
      return location.extracts.some((e) => e.faction === 'all' && sameName(e.name, marker.title)) ? 'sharedExit' : marker.kind;
    };
    const markers: Placed[] = [];
    for (const m of interactive.markers) {
      const out: Placed = { mapId, kind: kind(m), x: Math.round(m.x), y: Math.round(m.y), title: m.title, links: m.links.map(title) };
      if (m.text) out.text = m.text;
      const picture = imageUrl(m.image);
      if (picture) out.image = picture;
      // A shared extract has a PMC and a Scav marker side by side: one is enough.
      const twin = EXITS.has(out.kind)
        ? markers.find((o) => o.kind === out.kind && looseKey(o.title) === looseKey(out.title) && Math.hypot(o.x - out.x, o.y - out.y) < 80)
        : undefined;
      if (twin) {
        twin.text ??= out.text;
        twin.image ??= out.image;
      } else markers.push(out);
    }
    placed.push(...markers);
    plans.push({
      mapId,
      image,
      width: interactive.width,
      height: interactive.height,
      wiki: pageUrl(WIKI_BASE, `Map:${location.title}`),
      markers: markers.map(({ kind, x, y, title: name, text, image: picture }): MapMarker => ({
        kind,
        x,
        y,
        title: name,
        ...(text ? { text } : {}),
        ...(picture ? { image: picture } : {}),
      })),
    });
  }

  addCaches(plans, caches);

  // 2. The quests' guide pictures and the pins the markers give them.
  const pictures: Record<string, QuestPicture[]> = {};
  const pins: Record<string, QuestPin[]> = {};
  const maps = new Set(plans.map((p) => p.mapId));
  // With the places set by hand on the maps made by hand, only while those maps are in use.
  const allPlaces = withHandPlaces(places, hand, plans);
  for (const quest of wiki.quests.values()) {
    if (quest.removed || quest.arena) continue;
    const id = slug(questName(quest.title));
    const shown = quest.pictures.flatMap((p): QuestPicture[] => {
      const url = imageUrl(p.file);
      if (!url) return [];
      const mapId = p.section ? mapIdOf(p.section) : undefined;
      return [{ url, ...(p.caption ? { caption: p.caption } : {}), ...(p.section ? { section: p.section } : {}), ...(mapId ? { mapId } : {}) }];
    });
    if (shown.length) pictures[id] = shown;
    const found = questPins(quest, placed, title, mapIdOf, (name) => isKeyItem(wiki, name));
    const withUrl = quest.pictures.flatMap((p) => {
      const url = imageUrl(p.file);
      return url ? [{ ...p, url }] : [];
    });
    found.push(...markedPins(withUrl, guide, maps, found));
    const approved = allPlaces[id];
    const all = approved ? applyPlaces(quest.objectives.map((o) => o.text), found, approved, maps, imageUrl) : found;
    if (all.length) pins[id] = all;
  }

  // When the places made by hand were last checked, for the app to say.
  const cachesChecked = Object.fromEntries(
    Object.entries(caches).flatMap(([mapId, c]) => (c.checked && c.places.length && maps.has(mapId) ? [[mapId, c.checked]] : [])),
  );
  const checked = { ...(guideChecked ? { guidePlaces: guideChecked } : {}), ...(Object.keys(cachesChecked).length ? { caches: cachesChecked } : {}) };
  return { fetchedAt: wiki.fetchedAt, source, plans, pictures, pins, ...(Object.keys(checked).length ? { checked } : {}) };
}

/**
 * Pins where a quest's guide pictures mark a place, numbered when a picture marks several. A place
 * that a marker of the wiki already gives the quest, or another picture marks, is shown once.
 */
export function markedPins(
  pictures: { file: string; caption?: string; url: string }[],
  guide: GuidePlaces,
  maps: Set<string>,
  known: QuestPin[],
): QuestPin[] {
  const out: QuestPin[] = [];
  for (const picture of pictures) {
    const entry = guide[fileKey(picture.file)];
    if (!entry || !maps.has(entry.map)) continue;
    const places: QuestPin[] = [];
    for (const [x, y, r] of entry.places) {
      const near = (p: QuestPin) => p.mapId === entry.map && Math.hypot(p.x - x, p.y - y) < Math.max(60, r);
      if (!known.some(near) && !out.some(near) && !places.some(near)) places.push({ mapId: entry.map, x, y, reason: 'marked', title: '', image: picture.url, r });
    }
    const caption = picture.caption ?? 'Marked in the guide picture';
    places.forEach((place, i) => out.push({ ...place, title: places.length > 1 ? `${caption} (${i + 1}/${places.length})` : caption }));
  }
  return out;
}

/** The pins of one quest: objectives first, then the doors of the keys the quest needs. */
export function questPins(
  quest: WikiQuest,
  markers: Placed[],
  title: (name: string) => string,
  mapIdOf: (name: string) => string | undefined,
  isKey: (name: string) => boolean,
): QuestPin[] {
  const questMaps = new Set([...quest.locations, ...quest.objectives.flatMap((o) => o.links)].map(mapIdOf).filter((m): m is string => !!m));
  const out: QuestPin[] = [];
  const add = (found: Placed[], reason: QuestPin['reason'], objective?: number) => {
    for (const m of found) {
      if (out.some((p) => p.mapId === m.mapId && p.x === m.x && p.y === m.y)) continue;
      const pin: QuestPin = { mapId: m.mapId, x: m.x, y: m.y, reason, title: m.title };
      if (objective !== undefined) pin.objective = objective;
      if (m.text) pin.text = m.text;
      if (m.image) pin.image = m.image;
      out.push(pin);
    }
  };
  // What the quest's item table says a key is for, such as the room it opens.
  const notes = new Map(quest.items.filter((row) => row.notes).map((row) => [title(row.title), row.notes]));
  const opened = new Set<string>();
  const doorsOf = (key: string, here: Placed[]) => here.filter((m) => m.kind === 'locked' && m.links.includes(key));
  for (const [index, objective] of quest.objectives.entries()) {
    // An objective that names maps is on those; others are on the quest's maps.
    const own = new Set(objective.links.map(mapIdOf).filter((m): m is string => !!m));
    const maps = own.size ? own : questMaps;
    const here = markers.filter((m) => maps.has(m.mapId));
    const links = objective.links.map(title);
    const thing = links.find((link) => !mapIdOf(link));
    // Bosses spawn on their maps; other enemies on many, so only on the maps the objective names.
    const kill = KILL.test(objective.text) && !NO_KILL.test(objective.text);
    const enemies = kill && own.size > 0;
    for (const link of links) {
      if (mapIdOf(link)) continue;
      if (isKey(link)) {
        // A key to find (the thing the objective finds, not the key to where it is), or to hand over
        // or sell after finding it, is where it lies; else its door, the one the objective names.
        const find = (FIND.test(objective.text) && link === thing) || ['giveItem', 'sellItem'].includes(objectiveType(objective.text));
        if (find) add(here.filter((m) => (m.kind === 'key' || m.kind === 'keycard') && m.links.includes(link)), 'key', index);
        else {
          const doors = namedDoors(doorsOf(link, here), [objective.text, notes.get(link)], link);
          add(doors, 'door', index);
          if (doors.length) opened.add(link);
        }
      }
      if (kill) add(here.filter((m) => m.kind === 'boss' && m.links.includes(link)), 'boss', index);
      if (enemies) add(here.filter((m) => ENEMIES.has(m.kind) && m.links.includes(link)), 'enemy', index);
      add(
        here.filter((m) => (m.kind === 'loot' || m.kind === 'quest') && (m.links.includes(link) || looseKey(m.title) === looseKey(link))),
        'item',
        index,
      );
    }
    if (enemies && /\bsnipers?\b/i.test(objective.text)) add(here.filter((m) => m.kind === 'sniper'), 'enemy', index);
    if (EXIT.test(objective.text)) add(here.filter((m) => EXITS.has(m.kind) && mentions(objective.text, m.title)), 'extract', index);
    add(here.filter((m) => m.kind === 'transit' && usesTransit(objective.text, m, mapIdOf)), 'transit', index);
    add(here.filter((m) => m.kind === 'switch' && m.title.length > 6 && mentions(objective.text, m.title)), 'switch', index);
    // "Gain access to dorm room 214": a door the objective names as its place, whatever key opens it.
    const keys = links.filter((link) => isKey(link));
    add(here.filter((m) => m.kind === 'locked' && m.title.length > 6 && namesPlace(objective.text, m.title, keys)), 'door', index);
    add(here.filter((m) => m.kind === 'quest' && mentions(objective.text, m.title)), 'item', index);
  }
  // The keys the item table needs that no objective opens a door with: the doors its notes name.
  const here = markers.filter((m) => questMaps.has(m.mapId));
  for (const row of quest.items) {
    const key = title(row.title);
    if (!/required/i.test(row.requirement) || !isKey(row.title) || opened.has(key)) continue;
    add(namedDoors(doorsOf(key, here), [row.notes], key), 'door');
  }
  return out;
}
