import type { GameMode } from '../../src/data/types.ts';
import type { RawData } from './normalize.ts';

/**
 * Reads json.tarkov.dev, the static JSON files tarkov.dev itself uses (its GraphQL API has been
 * unavailable since mid-2026). Each dataset is a base document with ids and translation keys,
 * plus a language file (see translate.ts).
 *
 * The files reference other records by id (a task's trader, an objective's items, ...). This module
 * resolves those ids and rebuilds the nested shape that normalize.ts reads, so the rest of the
 * pipeline does not depend on the file layout. Field names are read defensively because the
 * layout is not formally documented.
 */

export const JSON_BASE = 'https://json.tarkov.dev';
/** tarkov.dev has no Swedish; game texts are fetched in English and the UI is translated. */
export const DATA_LANG = 'en';
export const DATASETS = ['traders', 'items', 'maps', 'hideout', 'tasks'] as const;
export type Dataset = (typeof DATASETS)[number];
/** Without these the snapshot is not written. Items only give names and icons, so they are optional. */
export const REQUIRED: Dataset[] = ['traders', 'maps', 'hideout', 'tasks'];

export const modeDir = (mode: GameMode) => (mode === 'pve' ? 'pve' : 'regular');
export const datasetUrl = (base: string, mode: GameMode, dataset: Dataset, lang?: string) =>
  `${base}/${modeDir(mode)}/${dataset}${lang ? `_${lang}` : ''}`;

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);
const list = (value: unknown): Obj[] => (Array.isArray(value) ? value.filter(isObject) : []);
const idOf = (value: unknown): string | undefined => str(value) ?? (isObject(value) ? str(value.id) : undefined);
/** An array as is; a single value as a one-entry array. */
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
/** A skill given by name, as an object with a name, or as a plain skill id. */
const skillName = (r: Obj) => str(r.name) ?? (isObject(r.skill) ? (str(r.skill.name) ?? str(r.skill.id)) : str(r.skill));
/** Item attributes as a list of { type, name, value }; also accepts an object such as { foundInRaid: true }. */
const attributes = (value: unknown) =>
  isObject(value)
    ? Object.entries(value).map(([key, v]) => ({ type: key, name: key, value: String(v) }))
    : list(value).map((a) => ({ type: a.type, name: a.name, value: a.value === undefined ? undefined : String(a.value) }));

/** The first id found under any of the keys (string id or object with id). */
function refId(obj: Obj, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const id = idOf(obj[key]);
    if (id) return id;
  }
  return undefined;
}

function pick(obj: Obj, ...keys: string[]): unknown {
  for (const key of keys) if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  return undefined;
}

/** Records from an array, or from an object keyed by id. */
function records(value: unknown): Obj[] {
  if (Array.isArray(value)) return value.filter(isObject);
  if (isObject(value)) {
    return Object.entries(value)
      .filter(([, v]) => isObject(v))
      .map(([key, v]) => ({ id: key, ...(v as Obj) }));
  }
  return [];
}

/** Finds a collection in a document: under one of `names` in `data`, or `data` itself. */
export function collection(doc: unknown, names: string[], looksRight: (record: Obj) => boolean): Obj[] {
  const data = isObject(doc) && 'data' in doc ? doc.data : doc;
  for (const name of names) {
    if (isObject(data) && name in data) {
      const found = records(data[name]).filter(looksRight);
      if (found.length) return found;
    }
  }
  return records(data).filter(looksRight);
}

const named = (r: Obj) => typeof r.name === 'string';

export interface AdaptResult {
  raw: RawData;
  /** How many tasks the file marks for each game mode, before filtering. */
  taskModes: Record<string, number>;
  /** Records found per kind, for the log. */
  found: Record<string, number>;
  /** Ids that were referenced but not found, per kind. */
  unresolved: Record<string, number>;
}

/**
 * Rebuilds the nested shape from the documents. With `mode`, tasks marked for the other mode only
 * (gameMode "pve" in a PvP snapshot, "regular" in a PvE one) are left out.
 */
export function adaptJsonApi(docs: Partial<Record<Dataset, unknown>>, mode?: GameMode): AdaptResult {
  const traders = collection(docs.traders, ['traders', 'Trader'], (r) => named(r) && (Array.isArray(r.levels) || 'normalizedName' in r));
  const items = collection(docs.items, ['items', 'Item'], named);
  const maps = collection(docs.maps, ['maps', 'Map'], (r) => named(r) && (Array.isArray(r.extracts) || 'normalizedName' in r));
  const mobs = collection(docs.maps, ['mobs', 'MobInfo'], named);
  const containers = collection(docs.maps, ['lootContainers', 'LootContainer'], named);
  const stations = collection(docs.hideout, ['hideoutStations', 'stations', 'hideout', 'HideoutStation'], (r) => named(r) && Array.isArray(r.levels));
  const allTasks = collection(docs.tasks, ['tasks', 'Task'], (r) => named(r) && (r.trader !== undefined || r.objectives !== undefined));
  const otherMode = mode === 'pve' ? 'regular' : mode === 'pvp' || mode === 'seasonal' ? 'pve' : undefined;
  const tasks = allTasks.filter((t) => !otherMode || t.gameMode !== otherMode);
  const taskModes: Record<string, number> = {};
  for (const t of allTasks) {
    const key = typeof t.gameMode === 'string' ? t.gameMode : 'unset';
    taskModes[key] = (taskModes[key] ?? 0) + 1;
  }
  const questItems = collection(docs.tasks, ['questItems', 'QuestItem'], named);

  const byId = (rows: Obj[]) => new Map(rows.map((r) => [String(r.id), r]));
  const lookups = {
    traders: byId(traders),
    items: byId(items),
    maps: byId(maps),
    mobs: byId(mobs),
    containers: byId(containers),
    questItems: byId(questItems),
  };
  const missing: Record<string, Set<string>> = {};
  const miss = (kind: string, id: string) => (missing[kind] ??= new Set()).add(id);

  const ref = (kind: 'traders' | 'maps', value: unknown) => {
    const id = idOf(value);
    if (!id) return null;
    const found = lookups[kind].get(id);
    if (!found) miss(kind, id);
    return { id, name: str(found?.name) ?? (isObject(value) ? str(value.name) : undefined) ?? id };
  };
  const itemRef = (value: unknown, kind: 'items' | 'questItems' = 'items') => {
    const id = idOf(value);
    if (!id) return null;
    const found = lookups[kind].get(id) ?? (kind === 'questItems' ? lookups.items.get(id) : undefined);
    if (!found && items.length) miss(kind, id);
    const source = found ?? (isObject(value) ? value : {});
    return {
      id,
      name: str(source.name) ?? id,
      shortName: str(source.shortName),
      iconLink: str(source.iconLink) ?? `https://assets.tarkov.dev/${id}-icon.webp`,
    };
  };
  const position = (value: Obj) =>
    isObject(value.position) ? value.position : typeof value.x === 'number' ? { x: value.x, y: value.y, z: value.z } : undefined;
  const zone = (z: Obj) => ({
    id: z.id,
    map: { id: refId(z, 'map', 'map_id', 'mapId') },
    position: position(z),
    outline: list(z.outline),
    top: z.top,
    bottom: z.bottom,
  });

  const objective = (o: Obj) => {
    // In findQuestItem, giveQuestItem and plantQuestItem objectives `item` is a quest item, not a regular one.
    const questType = typeof o.type === 'string' && /QuestItem$/.test(o.type);
    const itemList = Array.isArray(o.items) ? o.items : o.item !== undefined && !questType ? [o.item] : [];
    return {
      id: o.id,
      type: o.type,
      description: o.description,
      optional: o.optional,
      maps: (Array.isArray(o.maps) ? o.maps : Array.isArray(o.map_ids) ? o.map_ids : []).map((m) => ref('maps', m)),
      items: itemList.map((i) => itemRef(i)),
      count: o.count,
      foundInRaid: o.foundInRaid,
      questItem: itemRef(pick(o, 'questItem', 'questItemId') ?? (questType ? o.item : undefined), 'questItems'),
      markerItem: itemRef(o.markerItem),
      zones: list(o.zones).map(zone),
      possibleLocations: list(o.possibleLocations).map((l) => ({
        map: { id: refId(l, 'map', 'map_id', 'mapId') },
        positions: list(l.positions),
      })),
    };
  };

  const rewards = (r: unknown) => {
    if (!isObject(r)) return null;
    return {
      traderStanding: list(r.traderStanding).map((s) => ({
        trader: { id: refId(s, 'trader', 'trader_id', 'traderId') },
        standing: s.standing,
      })),
      items: list(r.items).map((i) => ({ item: itemRef(pick(i, 'item', 'item_id', 'id')), count: pick(i, 'count', 'quantity') })),
      offerUnlock: list(r.offerUnlock).map((o) => ({
        trader: { id: refId(o, 'trader', 'trader_id', 'traderId') },
        level: o.level,
        item: itemRef(pick(o, 'item', 'item_id')),
      })),
      skillLevelReward: list(r.skillLevelReward).map((s) => ({ name: skillName(s), level: s.level })),
      traderUnlock: (Array.isArray(r.traderUnlock) ? r.traderUnlock : [])
        .map((t) => ref('traders', isObject(t) ? (refId(t, 'trader', 'trader_id', 'id') ?? t) : t))
        .filter(Boolean),
    };
  };

  const rawTasks = tasks.map((t) => ({
    id: t.id,
    name: t.name,
    normalizedName: t.normalizedName,
    trader: ref('traders', pick(t, 'trader', 'trader_id', 'traderId')),
    map: ref('maps', pick(t, 'map', 'location_id', 'locationId', 'map_id')),
    experience: t.experience,
    minPlayerLevel: t.minPlayerLevel,
    kappaRequired: t.kappaRequired,
    lightkeeperRequired: t.lightkeeperRequired,
    factionName: t.factionName,
    wikiLink: t.wikiLink,
    taskImageLink: t.taskImageLink,
    taskRequirements: list(t.taskRequirements).map((r) => ({
      task: { id: refId(r, 'task', 'task_id', 'taskId') },
      status: asArray(r.status).filter((v) => typeof v === 'string'),
    })),
    traderRequirements: list(t.traderRequirements).map((r) => ({
      trader: { id: refId(r, 'trader', 'trader_id', 'traderId') },
      requirementType: pick(r, 'requirementType', 'type'),
      compareMethod: pick(r, 'compareMethod', 'compare_method', 'compare'),
      value: pick(r, 'value', 'level'),
    })),
    otherRequirements: list(t.otherRequirements).map((r) => ({
      type: r.type,
      variableId: r.variableId,
      compareMethod: pick(r, 'compareMethod', 'compare'),
      value: r.value,
      traders: asArray(r.traders).map((tr) => ref('traders', isObject(tr) ? (refId(tr, 'trader', 'trader_id', 'id') ?? tr) : tr)),
    })),
    neededKeys: list(t.neededKeys).map((k) => ({
      keys: (Array.isArray(k.keys) ? k.keys : Array.isArray(k.key_ids) ? k.key_ids : []).map((key) => itemRef(key)),
      map: ref('maps', pick(k, 'map', 'map_id', 'mapId')),
    })),
    objectives: list(t.objectives).map(objective),
    finishRewards: rewards(t.finishRewards),
  }));

  const rawTraders = traders.map((t) => ({
    id: t.id,
    name: t.name,
    normalizedName: t.normalizedName,
    imageLink: t.imageLink,
    levels: list(t.levels).map((l) => ({
      level: l.level,
      requiredPlayerLevel: l.requiredPlayerLevel,
      requiredReputation: l.requiredReputation,
      requiredCommerce: l.requiredCommerce,
    })),
  }));

  const rawStations = stations.map((s) => ({
    id: s.id,
    name: s.name,
    normalizedName: s.normalizedName,
    imageLink: s.imageLink,
    levels: list(s.levels).map((l) => ({
      level: l.level,
      constructionTime: l.constructionTime,
      itemRequirements: list(l.itemRequirements).map((r) => ({
        item: itemRef(pick(r, 'item', 'item_id', 'itemId')),
        count: pick(r, 'count', 'quantity'),
        attributes: attributes(r.attributes),
      })),
      stationLevelRequirements: list(l.stationLevelRequirements).map((r) => ({
        station: { id: refId(r, 'station', 'station_id', 'stationId') },
        level: r.level,
      })),
      skillRequirements: list(l.skillRequirements).map((r) => ({ name: skillName(r), level: r.level })),
      traderRequirements: list(l.traderRequirements).map((r) => ({
        trader: { id: refId(r, 'trader', 'trader_id', 'traderId') },
        value: pick(r, 'value', 'level'),
      })),
    })),
  }));

  const rawMaps = maps.map((m) => ({
    id: m.id,
    name: m.name,
    normalizedName: m.normalizedName,
    description: m.description,
    wiki: m.wiki,
    raidDuration: m.raidDuration,
    players: m.players,
    minPlayerLevel: m.minPlayerLevel,
    maxPlayerLevel: m.maxPlayerLevel,
    accessKeys: (Array.isArray(m.accessKeys) ? m.accessKeys : []).map((k) => itemRef(k)),
    bosses: list(m.bosses).map((b) => {
      const mobId = refId(b, 'boss', 'mob', 'id');
      const mob = mobId ? lookups.mobs.get(mobId) : undefined;
      if (mobId && !mob && mobs.length) miss('mobs', mobId);
      return {
        boss: {
          name: str(mob?.name) ?? str(b.name) ?? mobId,
          normalizedName: str(mob?.normalizedName) ?? str(b.normalizedName),
        },
        spawnChance: b.spawnChance,
        spawnLocations: list(b.spawnLocations).map((l) => ({ name: l.name, chance: l.chance })),
        escorts: list(b.escorts).map((e) => {
          const escortId = refId(e, 'mob', 'boss', 'id');
          return { boss: { name: str(escortId ? lookups.mobs.get(escortId)?.name : undefined) ?? str(e.name) ?? escortId } };
        }),
      };
    }),
    extracts: list(m.extracts).map((e) => ({ id: e.id, name: e.name, faction: e.faction, position: position(e) })),
    transits: list(m.transits).map((t) => ({
      id: t.id,
      description: t.description,
      map: { id: refId(t, 'map', 'map_id', 'mapId') },
      conditions: t.conditions,
      position: position(t),
    })),
    locks: list(m.locks).map((l) => ({
      lockType: l.lockType,
      key: itemRef(pick(l, 'key', 'key_id', 'keyId')),
      needsPower: l.needsPower,
      position: position(l),
    })),
    switches: list(m.switches).map((s) => ({ id: s.id, name: s.name, switchType: s.switchType, position: position(s) })),
    hazards: list(m.hazards).map((h) => ({ hazardType: h.hazardType, name: h.name, position: position(h) })),
    btrStops: list(m.btrStops).map((b) => ({ name: b.name, position: position(b) })),
    lootContainers: list(m.lootContainers).map((c) => {
      const containerId = refId(c, 'lootContainer', 'container', 'id');
      const container = containerId ? lookups.containers.get(containerId) : undefined;
      return {
        lootContainer: { id: containerId, name: str(container?.name) ?? str(c.name) },
        position: position(c),
      };
    }),
  }));

  return {
    raw: { tasks: rawTasks, traders: rawTraders, hideoutStations: rawStations, maps: rawMaps },
    taskModes,
    found: {
      tasks: tasks.length,
      traders: traders.length,
      stations: stations.length,
      maps: maps.length,
      items: items.length,
      questItems: questItems.length,
      mobs: mobs.length,
      containers: containers.length,
    },
    unresolved: Object.fromEntries(Object.entries(missing).map(([kind, ids]) => [kind, ids.size])),
  };
}

/** Whether a field holds something: not null, false, 0, an empty text, an empty list or an empty object. */
const isSet = (value: unknown) =>
  !(value === undefined || value === null || value === false || value === 0 || value === '') &&
  !(Array.isArray(value) && value.length === 0) &&
  !(isObject(value) && Object.keys(value).length === 0);

/**
 * Field names used by any of the records, three levels deep: `objectives[id type items zones[...]]`
 * for lists of records, `finishRewards{items}` for single records. A field that only some records
 * set gets the number of records that do: `kappaRequired:13`.
 */
function fields(rows: Obj[], depth = 3): string {
  const children = new Map<string, { values: unknown[]; listed: boolean; set: number }>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      let entry = children.get(key);
      if (!entry) children.set(key, (entry = { values: [], listed: false, set: 0 }));
      if (isSet(value)) entry.set += 1;
      if (Array.isArray(value)) {
        entry.listed = true;
        for (const v of value) entry.values.push(v);
      } else entry.values.push(value);
    }
  }
  return [...children]
    .slice(0, 40)
    .map(([key, { values, listed, set }]) => {
      const name = set < rows.length ? `${key}:${set}` : key;
      const objects = values.filter(isObject);
      if (depth === 0 || objects.length === 0) return name;
      const inner = fields(objects, depth - 1);
      return listed ? `${name}[${inner}]` : `${name}{${inner}}`;
    })
    .join(' ');
}

/** How a collection is stored, and the field names its records use. */
function describeCollection(value: unknown): string {
  if (Array.isArray(value)) {
    const rows = value.filter(isObject);
    return `${value.length} listed${rows.length ? ` (${fields(rows)})` : ''}`;
  }
  if (isObject(value)) {
    const rows = Object.values(value).filter(isObject);
    return rows.length ? `${Object.keys(value).length} keyed (${fields(rows)})` : `object (${Object.keys(value).slice(0, 10).join(' ')})`;
  }
  return typeof value;
}

/**
 * Field names (never values) of a document, for the log and for errors when the layout is not
 * recognised. A `data` whose entries all have a name is read as one keyed collection, otherwise per section.
 */
export function describeLayout(doc: unknown): string {
  if (!isObject(doc)) return Array.isArray(doc) ? describeCollection(doc) : typeof doc;
  const top = `top: ${Object.keys(doc).slice(0, 12).join(', ')}`;
  const data = doc.data;
  if (!isObject(data)) return data === undefined ? top : `${top}; data: ${describeCollection(data)}`;
  const entries = Object.entries(data);
  if (entries.length && entries.every(([, v]) => isObject(v) && 'name' in v)) return `${top}; data: ${describeCollection(data)}`;
  return `${top}; ${entries.map(([key, value]) => `data.${key}: ${describeCollection(value)}`).join('; ')}`;
}
