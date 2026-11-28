import type {
  DataMeta,
  GameData,
  GameMap,
  HideoutLevel,
  HideoutStation,
  ItemRef,
  MapPoint,
  Objective,
  Position,
  ProgressRequirement,
  Ref,
  Rewards,
  Task,
  Trader,
  Zone,
} from '../../src/data/types.ts';

/**
 * Turns raw tarkov.dev responses into the app's own data shapes.
 * Everything from the API is treated as possibly missing or null.
 */

export type Maybe<T> = T | null | undefined;
type List<T> = Maybe<Maybe<T>[]>;

export interface RawRef {
  id?: Maybe<string>;
  name?: Maybe<string>;
}
export interface RawItem extends RawRef {
  shortName?: Maybe<string>;
  iconLink?: Maybe<string>;
}
export interface RawPos {
  x?: Maybe<number>;
  y?: Maybe<number>;
  z?: Maybe<number>;
}
export interface RawZone {
  id?: Maybe<string>;
  map?: Maybe<RawRef>;
  position?: Maybe<RawPos>;
  outline?: List<RawPos>;
  top?: Maybe<number>;
  bottom?: Maybe<number>;
}
export interface RawObjective {
  id?: Maybe<string>;
  type?: Maybe<string>;
  description?: Maybe<string>;
  optional?: Maybe<boolean>;
  maps?: List<RawRef>;
  items?: List<RawItem>;
  item?: Maybe<RawItem>;
  count?: Maybe<number>;
  foundInRaid?: Maybe<boolean>;
  questItem?: Maybe<RawItem>;
  markerItem?: Maybe<RawItem>;
  zones?: List<RawZone>;
  possibleLocations?: List<{ map?: Maybe<RawRef>; positions?: List<RawPos> }>;
}
export interface RawTask {
  id?: Maybe<string>;
  name?: Maybe<string>;
  normalizedName?: Maybe<string>;
  trader?: Maybe<RawRef>;
  map?: Maybe<RawRef>;
  experience?: Maybe<number>;
  minPlayerLevel?: Maybe<number>;
  kappaRequired?: Maybe<boolean>;
  lightkeeperRequired?: Maybe<boolean>;
  factionName?: Maybe<string>;
  wikiLink?: Maybe<string>;
  taskImageLink?: Maybe<string>;
  taskRequirements?: List<{ task?: Maybe<RawRef>; status?: List<string> }>;
  traderRequirements?: List<{
    trader?: Maybe<RawRef>;
    requirementType?: Maybe<string>;
    compareMethod?: Maybe<string>;
    value?: Maybe<number>;
  }>;
  otherRequirements?: List<{
    type?: Maybe<string>;
    variableId?: Maybe<string>;
    compareMethod?: Maybe<string>;
    value?: Maybe<number>;
    traders?: List<RawRef>;
  }>;
  neededKeys?: List<{ keys?: List<RawItem>; map?: Maybe<RawRef> }>;
  objectives?: List<RawObjective>;
  finishRewards?: Maybe<{
    traderStanding?: List<{ trader?: Maybe<RawRef>; standing?: Maybe<number> }>;
    items?: List<{ item?: Maybe<RawItem>; count?: Maybe<number> }>;
    offerUnlock?: List<{ trader?: Maybe<RawRef>; level?: Maybe<number>; item?: Maybe<RawItem> }>;
    skillLevelReward?: List<{ name?: Maybe<string>; level?: Maybe<number> }>;
    traderUnlock?: List<RawRef>;
  }>;
}
export interface RawTrader extends RawRef {
  normalizedName?: Maybe<string>;
  imageLink?: Maybe<string>;
  levels?: List<{
    level?: Maybe<number>;
    requiredPlayerLevel?: Maybe<number>;
    requiredReputation?: Maybe<number>;
    requiredCommerce?: Maybe<number>;
  }>;
}
export interface RawStation extends RawRef {
  normalizedName?: Maybe<string>;
  imageLink?: Maybe<string>;
  levels?: List<{
    level?: Maybe<number>;
    constructionTime?: Maybe<number>;
    itemRequirements?: List<{
      item?: Maybe<RawItem>;
      count?: Maybe<number>;
      attributes?: List<{ type?: Maybe<string>; name?: Maybe<string>; value?: Maybe<string> }>;
    }>;
    stationLevelRequirements?: List<{ station?: Maybe<RawRef>; level?: Maybe<number> }>;
    skillRequirements?: List<{ name?: Maybe<string>; level?: Maybe<number> }>;
    traderRequirements?: List<{ trader?: Maybe<RawRef>; value?: Maybe<number>; level?: Maybe<number> }>;
  }>;
}
export interface RawMap extends RawRef {
  normalizedName?: Maybe<string>;
  description?: Maybe<string>;
  wiki?: Maybe<string>;
  raidDuration?: Maybe<number>;
  players?: Maybe<string>;
  minPlayerLevel?: Maybe<number>;
  maxPlayerLevel?: Maybe<number>;
  accessKeys?: List<RawItem>;
  bosses?: List<{
    boss?: Maybe<{ name?: Maybe<string>; normalizedName?: Maybe<string> }>;
    spawnChance?: Maybe<number>;
    spawnLocations?: List<{ name?: Maybe<string>; chance?: Maybe<number> }>;
    escorts?: List<{ boss?: Maybe<{ name?: Maybe<string> }> }>;
  }>;
  extracts?: List<{ id?: Maybe<string>; name?: Maybe<string>; faction?: Maybe<string>; position?: Maybe<RawPos> }>;
  transits?: List<{
    id?: Maybe<string>;
    description?: Maybe<string>;
    map?: Maybe<RawRef>;
    conditions?: Maybe<string>;
    position?: Maybe<RawPos>;
  }>;
  locks?: List<{ lockType?: Maybe<string>; key?: Maybe<RawItem>; needsPower?: Maybe<boolean>; position?: Maybe<RawPos> }>;
  switches?: List<{ id?: Maybe<string>; name?: Maybe<string>; switchType?: Maybe<string>; position?: Maybe<RawPos> }>;
  hazards?: List<{ hazardType?: Maybe<string>; name?: Maybe<string>; position?: Maybe<RawPos> }>;
  btrStops?: List<{ name?: Maybe<string>; position?: Maybe<RawPos> }>;
  lootContainers?: List<{ lootContainer?: Maybe<RawRef>; position?: Maybe<RawPos> }>;
}

export interface RawData {
  tasks: unknown[];
  traders: unknown[];
  hideoutStations: unknown[];
  maps: unknown[];
}

/** A list of the non-empty entries. Anything that is not an array counts as empty. */
const list = <T>(value: List<T>): T[] =>
  Array.isArray(value) ? value.filter((v): v is T => v !== null && v !== undefined) : [];
const num = (value: Maybe<number>): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const str = (value: Maybe<string>): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;
const byLevel = <T extends { level: number }>(a: T, b: T) => a.level - b.level;

export function normalizeRef(raw: Maybe<RawRef>): Ref | undefined {
  const id = str(raw?.id);
  if (!id) return undefined;
  return { id, name: str(raw?.name) ?? id };
}

export function normalizeItem(raw: Maybe<RawItem>): ItemRef | undefined {
  const ref = normalizeRef(raw);
  if (!ref) return undefined;
  const item: ItemRef = { ...ref };
  const shortName = str(raw?.shortName);
  const icon = str(raw?.iconLink);
  if (shortName) item.shortName = shortName;
  if (icon) item.icon = icon;
  return item;
}

export function normalizePosition(raw: Maybe<RawPos>): Position | undefined {
  const x = num(raw?.x);
  const y = num(raw?.y);
  const z = num(raw?.z);
  if (x === undefined || y === undefined || z === undefined) return undefined;
  return { x, y, z };
}

function normalizeZone(raw: RawZone): Zone | undefined {
  const id = str(raw.id);
  if (!id) return undefined;
  const zone: Zone = { id, mapId: str(raw.map?.id) ?? null };
  const position = normalizePosition(raw.position);
  const outline = list(raw.outline).map(normalizePosition).filter((p): p is Position => !!p);
  const top = num(raw.top);
  const bottom = num(raw.bottom);
  if (position) zone.position = position;
  if (outline.length) zone.outline = outline;
  if (top !== undefined) zone.top = top;
  if (bottom !== undefined) zone.bottom = bottom;
  return zone;
}

function normalizeObjective(raw: RawObjective): Objective | undefined {
  const id = str(raw.id);
  if (!id) return undefined;
  const objective: Objective = {
    id,
    type: str(raw.type) ?? 'unknown',
    description: str(raw.description) ?? '',
    optional: raw.optional === true,
    mapIds: list(raw.maps)
      .map((m) => str(m.id))
      .filter((m): m is string => !!m),
  };

  const items = (raw.items ? list(raw.items) : raw.item ? [raw.item] : [])
    .map(normalizeItem)
    .filter((i): i is ItemRef => !!i);
  if (items.length) objective.items = items;

  const count = num(raw.count);
  if (count !== undefined) objective.count = count;
  if (typeof raw.foundInRaid === 'boolean') objective.foundInRaid = raw.foundInRaid;

  const questItem = normalizeItem(raw.questItem);
  if (questItem) objective.questItem = questItem;
  const markerItem = normalizeItem(raw.markerItem);
  if (markerItem) objective.markerItem = markerItem;

  const zones = list(raw.zones)
    .map(normalizeZone)
    .filter((z): z is Zone => !!z);
  if (zones.length) objective.zones = zones;

  const locations = list(raw.possibleLocations)
    .map((l) => ({
      mapId: str(l.map?.id) ?? null,
      positions: list(l.positions)
        .map(normalizePosition)
        .filter((p): p is Position => !!p),
    }))
    .filter((l) => l.positions.length > 0);
  if (locations.length) objective.locations = locations;

  return objective;
}

function normalizeRewards(raw: RawTask): Rewards {
  const r = raw.finishRewards;
  return {
    xp: num(raw.experience) ?? 0,
    standing: list(r?.traderStanding)
      .map((s) => ({ traderId: str(s.trader?.id) ?? '', value: num(s.standing) ?? 0 }))
      .filter((s) => s.traderId && s.value !== 0),
    items: list(r?.items)
      .map((i) => ({ item: normalizeItem(i.item), count: num(i.count) ?? 1 }))
      .filter((i): i is { item: ItemRef; count: number } => !!i.item),
    offers: list(r?.offerUnlock)
      .map((o) => ({ traderId: str(o.trader?.id) ?? '', level: num(o.level) ?? 1, item: normalizeItem(o.item) }))
      .filter((o): o is { traderId: string; level: number; item: ItemRef } => !!o.traderId && !!o.item),
    skills: list(r?.skillLevelReward)
      .map((s) => ({ name: str(s.name) ?? '', level: num(s.level) ?? 0 }))
      .filter((s) => s.name),
    traders: list(r?.traderUnlock)
      .map(normalizeRef)
      .filter((t): t is Ref => !!t),
  };
}

export function normalizeTask(raw: RawTask): Task | undefined {
  const id = str(raw.id);
  const name = str(raw.name);
  const traderId = str(raw.trader?.id);
  if (!id || !name || !traderId) return undefined;

  const faction = str(raw.factionName)?.toLowerCase();
  const task: Task = {
    id,
    name,
    traderId,
    mapId: str(raw.map?.id) ?? null,
    minLevel: Math.max(1, num(raw.minPlayerLevel) ?? 1),
    faction: faction === 'usec' || faction === 'bear' ? faction : 'any',
    kappa: raw.kappaRequired === true,
    lightkeeper: raw.lightkeeperRequired === true,
    requires: list(raw.taskRequirements)
      .map((r) => ({
        taskId: str(r.task?.id) ?? '',
        status: list(r.status).map((s) => s.toLowerCase()),
      }))
      .filter((r) => r.taskId)
      .map((r) => (r.status.length ? r : { ...r, status: ['complete'] })),
    traderRequirements: list(raw.traderRequirements)
      .map((r) => ({
        traderId: str(r.trader?.id) ?? '',
        type: str(r.requirementType) ?? 'level',
        compare: str(r.compareMethod) ?? '>=',
        value: num(r.value) ?? 0,
      }))
      .filter((r) => r.traderId),
    progress: list(raw.otherRequirements).map((r) => {
      const requirement: ProgressRequirement = {
        type: str(r.type) ?? 'unknown',
        traderIds: list(r.traders)
          .map((t) => str(t.id))
          .filter((id): id is string => !!id),
      };
      const variableId = str(r.variableId);
      const compare = str(r.compareMethod);
      const value = num(r.value);
      if (variableId) requirement.variableId = variableId;
      if (compare) requirement.compare = compare;
      if (value !== undefined) requirement.value = value;
      return requirement;
    }),
    keys: list(raw.neededKeys)
      .map((k) => ({
        mapId: str(k.map?.id) ?? null,
        keys: list(k.keys)
          .map(normalizeItem)
          .filter((i): i is ItemRef => !!i),
      }))
      .filter((k) => k.keys.length),
    objectives: list(raw.objectives)
      .map(normalizeObjective)
      .filter((o): o is Objective => !!o),
    rewards: normalizeRewards(raw),
  };
  const slug = str(raw.normalizedName);
  const wiki = str(raw.wikiLink);
  const image = str(raw.taskImageLink);
  if (slug) task.slug = slug;
  if (wiki) task.wiki = wiki;
  if (image) task.image = image;
  return task;
}

export function normalizeTrader(raw: RawTrader): Trader | undefined {
  const ref = normalizeRef(raw);
  if (!ref) return undefined;
  const trader: Trader = {
    ...ref,
    levels: list(raw.levels)
      .map((l) => ({
        level: num(l.level) ?? 0,
        playerLevel: num(l.requiredPlayerLevel),
        reputation: num(l.requiredReputation),
        commerce: num(l.requiredCommerce),
      }))
      .filter((l) => l.level > 0)
      .sort(byLevel),
  };
  const slug = str(raw.normalizedName);
  const image = str(raw.imageLink);
  if (slug) trader.slug = slug;
  if (image) trader.image = image;
  return trader;
}

const isFoundInRaid = (attributes: List<{ type?: Maybe<string>; name?: Maybe<string>; value?: Maybe<string> }>) =>
  list(attributes).some(
    (a) => (a.type === 'foundInRaid' || a.name === 'foundInRaid') && String(a.value).toLowerCase() === 'true',
  );

export function normalizeStation(raw: RawStation): HideoutStation | undefined {
  const ref = normalizeRef(raw);
  if (!ref) return undefined;
  const levels: HideoutLevel[] = list(raw.levels)
    .map((l) => ({
      level: num(l.level) ?? 0,
      constructionTime: num(l.constructionTime) ?? 0,
      items: list(l.itemRequirements)
        .map((r) => {
          const item = normalizeItem(r.item);
          if (!item) return undefined;
          return isFoundInRaid(r.attributes)
            ? { item, count: num(r.count) ?? 1, foundInRaid: true }
            : { item, count: num(r.count) ?? 1 };
        })
        .filter((r) => r !== undefined),
      stations: list(l.stationLevelRequirements)
        .map((r) => ({ stationId: str(r.station?.id) ?? '', level: num(r.level) ?? 0 }))
        .filter((r) => r.stationId && r.level > 0),
      skills: list(l.skillRequirements)
        .map((r) => ({ name: str(r.name) ?? '', level: num(r.level) ?? 0 }))
        .filter((r) => r.name),
      traders: list(l.traderRequirements)
        .map((r) => ({ traderId: str(r.trader?.id) ?? '', level: num(r.value) ?? num(r.level) ?? 0 }))
        .filter((r) => r.traderId),
    }))
    .filter((l) => l.level > 0)
    .sort(byLevel);
  const station: HideoutStation = { ...ref, levels };
  const slug = str(raw.normalizedName);
  const image = str(raw.imageLink);
  if (slug) station.slug = slug;
  if (image) station.image = image;
  return station;
}

const STASH = /cache|stash/i;

function point(name: Maybe<string>, position: Maybe<RawPos>, id?: Maybe<string>): MapPoint {
  const p: MapPoint = { name: str(name) ?? '?' };
  const pos = normalizePosition(position);
  const pid = str(id);
  if (pid) p.id = pid;
  if (pos) p.position = pos;
  return p;
}

export function normalizeMap(raw: RawMap): GameMap | undefined {
  const ref = normalizeRef(raw);
  if (!ref) return undefined;
  const map: GameMap = {
    ...ref,
    accessKeys: list(raw.accessKeys)
      .map(normalizeItem)
      .filter((i): i is ItemRef => !!i),
    bosses: list(raw.bosses).map((b) => {
      const boss: GameMap['bosses'][number] = {
        name: str(b.boss?.name) ?? '?',
        chance: num(b.spawnChance) ?? 0,
        locations: list(b.spawnLocations).map((l) => ({ name: str(l.name) ?? '?', chance: num(l.chance) ?? 0 })),
      };
      const slug = str(b.boss?.normalizedName);
      if (slug) boss.slug = slug;
      const escorts = [...new Set(list(b.escorts).map((e) => str(e.boss?.name)).filter((n): n is string => !!n))];
      if (escorts.length) boss.escorts = escorts;
      return boss;
    }),
    extracts: list(raw.extracts).map((e) => ({
      ...point(e.name, e.position, e.id),
      faction: str(e.faction)?.toLowerCase() ?? 'shared',
    })),
    transits: list(raw.transits).map((t) => {
      const transit: GameMap['transits'][number] = {
        ...point(t.description, t.position, t.id),
        toMapId: str(t.map?.id) ?? null,
      };
      const conditions = str(t.conditions);
      if (conditions) transit.conditions = conditions;
      return transit;
    }),
    locks: list(raw.locks).map((l) => {
      const key = normalizeItem(l.key);
      const lock: GameMap['locks'][number] = point(key?.name ?? l.lockType, l.position);
      const lockType = str(l.lockType);
      if (lockType) lock.lockType = lockType;
      if (key) lock.key = key;
      if (typeof l.needsPower === 'boolean') lock.needsPower = l.needsPower;
      return lock;
    }),
    switches: list(raw.switches).map((s) => {
      const sw: GameMap['switches'][number] = point(s.name, s.position, s.id);
      const switchType = str(s.switchType);
      if (switchType) sw.switchType = switchType;
      return sw;
    }),
    hazards: list(raw.hazards).map((h) => {
      const hazard: GameMap['hazards'][number] = point(h.name ?? h.hazardType, h.position);
      const hazardType = str(h.hazardType);
      if (hazardType) hazard.hazardType = hazardType;
      return hazard;
    }),
    btrStops: list(raw.btrStops).map((b) => point(b.name, b.position)),
    stashes: list(raw.lootContainers)
      .filter((c) => STASH.test(c.lootContainer?.name ?? ''))
      .map((c) => point(c.lootContainer?.name, c.position)),
  };
  const slug = str(raw.normalizedName);
  const description = str(raw.description);
  const wiki = str(raw.wiki);
  const raidDuration = num(raw.raidDuration);
  const players = str(raw.players);
  const minLevel = num(raw.minPlayerLevel);
  const maxLevel = num(raw.maxPlayerLevel);
  if (slug) map.slug = slug;
  if (description) map.description = description;
  if (wiki) map.wiki = wiki;
  if (raidDuration !== undefined) map.raidDuration = raidDuration;
  if (players) map.players = players;
  if (minLevel !== undefined) map.minLevel = minLevel;
  if (maxLevel !== undefined) map.maxLevel = maxLevel;
  return map;
}

function uniqueById<T extends { id: string }>(values: (T | undefined)[]): T[] {
  const seen = new Map<string, T>();
  for (const value of values) if (value && !seen.has(value.id)) seen.set(value.id, value);
  return [...seen.values()];
}

/** Normalizes each record; an error names the record, so a changed source field is easy to find. */
function each<R, T>(kind: string, rows: unknown[], normalize: (row: R) => T | undefined): (T | undefined)[] {
  return rows.map((row, index) => {
    if (!row) return undefined;
    try {
      return normalize(row as R);
    } catch (error) {
      const id = (row as { id?: unknown }).id ?? `#${index}`;
      throw new Error(`${kind} ${String(id)}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  });
}

export function normalizeGameData(raw: RawData, meta: Omit<DataMeta, 'counts'>): GameData {
  const tasks = uniqueById(each('task', raw.tasks, normalizeTask));
  const traders = uniqueById(each('trader', raw.traders, normalizeTrader));
  const hideout = uniqueById(each('station', raw.hideoutStations, normalizeStation)).sort((a, b) =>
    a.name.localeCompare(b.name, 'en'),
  );
  const maps = uniqueById(each('map', raw.maps, normalizeMap)).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return {
    meta: {
      ...meta,
      counts: { tasks: tasks.length, traders: traders.length, stations: hideout.length, maps: maps.length },
    },
    tasks,
    traders,
    hideout,
    maps,
  };
}
