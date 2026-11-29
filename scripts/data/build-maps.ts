/**
 * Builds public/data/maps.json from the Escape from Tarkov Wiki: the wiki's interactive maps
 * (picture, size and markers), the pictures of the quests' guides, and the places of quests that the
 * markers show. Pure, like build.ts; the same file serves every game mode.
 *
 * The wiki marks no quest objectives on its maps. A quest gets a pin where an objective, or a key
 * the quest needs, leads to a marker: the door its key opens, where the key lies, the boss to kill,
 * the extract, switch or item it names. Many guides also have a map picture with the place marked in
 * red: scripts/data/guide-places.json has those places on the interactive map (see markedPins).
 */
import type { MapData, MapMarker, MapPlan, MarkerKind, QuestPicture, QuestPin } from '../../src/data/types.ts';
import { isKeyItem, mapLookup, objectiveType, questName, slug } from './build.ts';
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
const EXIT = /\b(?:extract|exit|leave)\b/i;
const EXITS = new Set<MarkerKind>(['exit', 'scavExit', 'sharedExit', 'transit']);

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

export function buildMapData(wiki: WikiBundle, source: MapData['source'] = 'wiki', guide: GuidePlaces = {}): MapData {
  const title = (t: string) => resolveTitle(wiki.aliases, t);
  const imageUrl = (file?: string) => (file ? wiki.images.get(fileKey(file)) : undefined);
  const { locations, mapIdOf } = mapLookup(wiki);

  // 1. The maps with an interactive map and its picture.
  const plans: MapPlan[] = [];
  const placed: Placed[] = [];
  for (const location of locations) {
    const interactive = wiki.interactiveMaps.get(titleKey(location.title));
    const image = imageUrl(interactive?.image);
    if (!interactive || !image || !interactive.width || !interactive.height) continue;
    const mapId = slug(location.title);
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

  // 2. The quests' guide pictures and the pins the markers give them.
  const pictures: Record<string, QuestPicture[]> = {};
  const pins: Record<string, QuestPin[]> = {};
  const maps = new Set(plans.map((p) => p.mapId));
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
    if (found.length) pins[id] = found;
  }

  return { fetchedAt: wiki.fetchedAt, source, plans, pictures, pins };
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
  for (const [index, objective] of quest.objectives.entries()) {
    // An objective that names maps is on those; others are on the quest's maps.
    const own = new Set(objective.links.map(mapIdOf).filter((m): m is string => !!m));
    const maps = own.size ? own : questMaps;
    const here = markers.filter((m) => maps.has(m.mapId));
    const links = objective.links.map(title);
    for (const link of links) {
      if (mapIdOf(link)) continue;
      if (isKey(link)) {
        // A key to find, or to hand over or sell (after finding it), is where it lies; else its door.
        const find = FIND.test(objective.text) || ['giveItem', 'sellItem'].includes(objectiveType(objective.text));
        add(
          here.filter((m) => (find ? m.kind === 'key' || m.kind === 'keycard' : m.kind === 'locked') && m.links.includes(link)),
          find ? 'key' : 'door',
          index,
        );
      }
      if (KILL.test(objective.text)) add(here.filter((m) => m.kind === 'boss' && m.links.includes(link)), 'boss', index);
      add(
        here.filter((m) => (m.kind === 'loot' || m.kind === 'quest') && (m.links.includes(link) || looseKey(m.title) === looseKey(link))),
        'item',
        index,
      );
    }
    if (EXIT.test(objective.text)) add(here.filter((m) => EXITS.has(m.kind) && mentions(objective.text, m.title)), 'extract', index);
    add(here.filter((m) => m.kind === 'switch' && m.title.length > 6 && mentions(objective.text, m.title)), 'switch', index);
    add(here.filter((m) => m.kind === 'quest' && mentions(objective.text, m.title)), 'item', index);
  }
  const here = markers.filter((m) => questMaps.has(m.mapId));
  for (const row of quest.items) {
    if (!/required/i.test(row.requirement) || !isKey(row.title)) continue;
    add(here.filter((m) => m.kind === 'locked' && m.links.includes(title(row.title))), 'door');
  }
  return out;
}
