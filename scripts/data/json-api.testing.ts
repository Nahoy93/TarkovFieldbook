import type { GameMode } from '../../src/data/types.ts';
import { HttpError } from './http.ts';
import { JSON_BASE, modeDir } from './json-api.ts';
import type { Maybe, RawData, RawItem, RawMap, RawObjective, RawStation, RawTask, RawTrader } from './normalize.ts';

/**
 * Test helpers: rewrites the sample data (nested, as normalize.ts reads it) into the json.tarkov.dev
 * layout, so the adapter can be checked against the known result. Records are keyed by id or listed,
 * references are ids under varying key names, and texts are translation keys with a separate
 * English language file, translated partly through JSONPath lists and partly by the fallback walk.
 */

type Obj = Record<string, unknown>;
type Texts = Record<string, string>;
const ids = <T extends { id?: Maybe<string> }>(values: Maybe<Maybe<T>[]>) => (values ?? []).map((v) => v?.id);

export function toJsonApi(raw: RawData): Record<string, unknown> {
  const texts = { traders: {} as Texts, items: {} as Texts, maps: {} as Texts, hideout: {} as Texts, tasks: {} as Texts };
  const key = (into: Texts, id: string, field: string, text: Maybe<string>) => {
    if (!text) return text;
    const k = field ? `${id} ${field}` : id;
    into[k] = text;
    return k;
  };

  const items: Record<string, Obj> = {};
  const item = (i: Maybe<RawItem>) => {
    if (!i?.id) return null;
    items[i.id] ??= { id: i.id, name: key(texts.items, i.id, 'Name', i.name), shortName: key(texts.items, i.id, 'ShortName', i.shortName) };
    return i.id;
  };
  const questItems: Record<string, Obj> = {};
  const questItem = (i: Maybe<RawItem>) => {
    if (!i?.id) return null;
    questItems[i.id] ??= { name: key(texts.tasks, i.id, 'Name', i.name), shortName: key(texts.tasks, i.id, 'ShortName', i.shortName) };
    return i.id;
  };

  const objective = (o: RawObjective): Obj => ({
    id: o.id,
    type: o.type,
    // Objective texts are keyed by the bare objective id, so only the JSONPath list can translate them.
    description: o.id ? key(texts.tasks, o.id, '', o.description) : o.description,
    optional: o.optional,
    maps: ids(o.maps),
    items: o.items ? o.items.map(item) : undefined,
    count: o.count,
    foundInRaid: o.foundInRaid,
    ...(o.questItem ? (o.type === 'findQuestItem' ? { item: questItem(o.questItem) } : { questItem: questItem(o.questItem) }) : {}),
    markerItem: item(o.markerItem),
    zones: o.zones?.map((z) => ({ ...z, map: z?.map?.id })),
    possibleLocations: o.possibleLocations?.map((l) => ({ map: l?.map?.id, positions: l?.positions })),
  });

  const task = (t: RawTask): Obj => ({
    ...t,
    name: key(texts.tasks, t.id ?? '', 'name', t.name),
    trader: t.trader?.id,
    map: undefined,
    location_id: t.map?.id ?? null,
    factionName: t.factionName?.toLowerCase(),
    taskRequirements: t.taskRequirements?.map((r) => ({ task: r?.task?.id, status: r?.status })),
    traderRequirements: t.traderRequirements?.map((r) => ({ ...r, trader: undefined, trader_id: r?.trader?.id })),
    neededKeys: t.neededKeys?.map((k) => ({ key_ids: (k?.keys ?? []).map(item), map_id: k?.map?.id })),
    objectives: t.objectives?.map((o) => (o ? objective(o) : o)),
    finishRewards: t.finishRewards && {
      traderStanding: t.finishRewards.traderStanding?.map((s) => ({ trader_id: s?.trader?.id, standing: s?.standing })),
      items: t.finishRewards.items?.map((i) => ({ item: item(i?.item), count: i?.count })),
      offerUnlock: t.finishRewards.offerUnlock?.map((o) => ({ trader_id: o?.trader?.id, level: o?.level, item: item(o?.item) })),
      skillLevelReward: t.finishRewards.skillLevelReward,
      traderUnlock: ids(t.finishRewards.traderUnlock),
    },
  });

  const trader = (t: RawTrader): Obj => ({
    name: key(texts.traders, t.id ?? '', 'Nickname', t.name),
    normalizedName: t.normalizedName,
    imageLink: t.imageLink,
    levels: t.levels,
  });

  const station = (s: RawStation): Obj => ({
    ...s,
    name: key(texts.hideout, s.id ?? '', 'Name', s.name),
    levels: s.levels?.map((l) => ({
      ...l,
      itemRequirements: l?.itemRequirements?.map((r) => ({ item: item(r?.item), count: r?.count, attributes: r?.attributes })),
      stationLevelRequirements: l?.stationLevelRequirements?.map((r) => ({ station: r?.station?.id, level: r?.level })),
      traderRequirements: l?.traderRequirements?.map((r) => ({ trader_id: r?.trader?.id, value: r?.value })),
    })),
  });

  const mobs: Record<string, Obj> = {};
  const containers: Record<string, Obj> = {};
  const map = (m: RawMap): Obj => ({
    ...m,
    name: key(texts.maps, m.id ?? '', 'Name', m.name),
    description: key(texts.maps, m.id ?? '', 'Description', m.description),
    accessKeys: (m.accessKeys ?? []).map(item),
    bosses: m.bosses?.map((b) => {
      const mobId = b?.boss?.normalizedName ?? '';
      mobs[mobId] ??= { name: key(texts.maps, mobId, 'Name', b?.boss?.name), normalizedName: mobId };
      return { id: mobId, spawnChance: b?.spawnChance, spawnLocations: b?.spawnLocations };
    }),
    extracts: m.extracts?.map((e) => ({ ...e, name: key(texts.maps, e?.id ?? '', 'Name', e?.name) })),
    transits: m.transits?.map((t) => ({ ...t, description: key(texts.maps, t?.id ?? '', 'Description', t?.description), map: t?.map?.id })),
    locks: m.locks?.map((l) => ({ ...l, key: item(l?.key) })),
    lootContainers: m.lootContainers?.map((c) => {
      const containerId = c?.lootContainer?.id ?? '';
      containers[containerId] ??= { name: key(texts.maps, containerId, 'Name', c?.lootContainer?.name) };
      return { lootContainer: containerId, position: c?.position };
    }),
  });

  const keyed = <T extends { id?: Maybe<string> }>(rows: T[], convert: (row: T) => Obj) =>
    Object.fromEntries(rows.map((row) => [row.id, convert(row)]));

  const tasksDoc = {
    data: { tasks: (raw.tasks as RawTask[]).map(task), questItems, achievements: [], prestige: [] },
    translations: [
      '$.data.tasks.*.name',
      '$.data.tasks.*.objectives.*.description',
      "$.data.questItems.*['name']",
      '$.data.questItems[*].shortName',
    ],
  };
  const tradersDoc = { data: keyed(raw.traders as RawTrader[], trader), translations: ['$.data.*.name'] };
  const hideoutDoc = { data: keyed(raw.hideoutStations as RawStation[], station), translations: ['$.data.*.name'] };
  const mapsDoc = {
    data: { maps: (raw.maps as RawMap[]).map(map), mobs, lootContainers: containers, stationaryWeapons: {}, goonReports: [] },
    translations: ['$.data.maps.*.name', '$.data.maps.*.description', '$.data.mobs.*.name', '$.data..lootContainers.*.name'],
  };
  // Built last: the converters above fill `items` and the texts.
  const itemsDoc = { data: items, translations: ['$.data.*.name', '$.data.*.shortName'] };

  return {
    traders: tradersDoc,
    traders_en: texts.traders,
    items: itemsDoc,
    items_en: texts.items,
    maps: mapsDoc,
    maps_en: texts.maps,
    hideout: hideoutDoc,
    hideout_en: { data: texts.hideout },
    tasks: tasksDoc,
    tasks_en: { data: texts.tasks },
  };
}

/** A fake json.tarkov.dev: serves `docs` under one mode's folder and answers 404 for anything else. */
export function serve(docs: Record<string, unknown>, mode: GameMode, base = JSON_BASE) {
  const seen: string[] = [];
  const prefix = `${base}/${modeDir(mode)}/`;
  const get = async (url: string) => {
    seen.push(url);
    const name = url.startsWith(prefix) ? url.slice(prefix.length) : '';
    if (!(name in docs)) throw new HttpError(404, `HTTP 404 for ${url}: Not Found`);
    // A copy per request: translation rewrites documents in place.
    return structuredClone(docs[name]);
  };
  return { get, seen };
}
