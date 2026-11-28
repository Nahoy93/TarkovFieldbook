import type { GameMode } from '../../src/data/types.ts';

/**
 * GraphQL queries against the tarkov.dev API.
 *
 * Each root list (tasks, traders, hideout stations, maps) is fetched in "parts".
 * The required part holds fields we know exist; optional parts hold the rest.
 * If the API schema changes and an optional part stops validating, the snapshot
 * is still written without it and the failure is recorded in `meta.parts`.
 * A part may list alternative field sets, tried in order.
 */

export type Root = 'tasks' | 'traders' | 'hideoutStations' | 'maps';

export interface QueryPart {
  name: string;
  root: Root;
  optional: boolean;
  fields: string[];
}

const ITEM = 'id name shortName iconLink';
const POS = 'x y z';
const ZONE = `id map { id } position { ${POS} } outline { ${POS} } top bottom`;

export const PARTS: QueryPart[] = [
  // Tasks
  {
    name: 'tasks',
    root: 'tasks',
    optional: false,
    fields: [
      `id name trader { id name } map { id name } experience minPlayerLevel kappaRequired wikiLink taskImageLink
       taskRequirements { task { id } status }
       objectives { id type description optional maps { id name } }`,
    ],
  },
  { name: 'tasks.flags', root: 'tasks', optional: true, fields: ['id normalizedName factionName lightkeeperRequired'] },
  {
    name: 'tasks.traderRequirements',
    root: 'tasks',
    optional: true,
    fields: ['id traderRequirements { trader { id } requirementType compareMethod value }'],
  },
  { name: 'tasks.keys', root: 'tasks', optional: true, fields: [`id neededKeys { keys { ${ITEM} } map { id } }`] },
  {
    name: 'tasks.rewards',
    root: 'tasks',
    optional: true,
    fields: [
      `id finishRewards {
         traderStanding { trader { id } standing }
         items { item { ${ITEM} } count }
         offerUnlock { trader { id } level item { ${ITEM} } }
         skillLevelReward { name level }
         traderUnlock { id name }
       }`,
    ],
  },
  {
    name: 'tasks.objectiveItems',
    root: 'tasks',
    optional: true,
    fields: [
      `id objectives { id ... on TaskObjectiveItem { items { ${ITEM} } count foundInRaid } }`,
      `id objectives { id ... on TaskObjectiveItem { item { ${ITEM} } count foundInRaid } }`,
    ],
  },
  {
    name: 'tasks.questItems',
    root: 'tasks',
    optional: true,
    fields: [
      `id objectives { id ... on TaskObjectiveQuestItem { questItem { ${ITEM} } count possibleLocations { map { id } positions { ${POS} } } } }`,
      `id objectives { id ... on TaskObjectiveQuestItem { questItem { ${ITEM} } count } }`,
    ],
  },
  {
    name: 'tasks.markers',
    root: 'tasks',
    optional: true,
    fields: [`id objectives { id ... on TaskObjectiveMark { markerItem { ${ITEM} } } }`],
  },
  {
    name: 'tasks.zones',
    root: 'tasks',
    optional: true,
    fields: [
      `id objectives { id
         ... on TaskObjectiveBasic { zones { ${ZONE} } }
         ... on TaskObjectiveMark { zones { ${ZONE} } }
         ... on TaskObjectiveQuestItem { zones { ${ZONE} } } }`,
    ],
  },
  {
    name: 'tasks.zonesMore',
    root: 'tasks',
    optional: true,
    fields: [
      `id objectives { id
         ... on TaskObjectiveItem { zones { ${ZONE} } }
         ... on TaskObjectiveShoot { zones { ${ZONE} } }
         ... on TaskObjectiveUseItem { zones { ${ZONE} } } }`,
    ],
  },

  // Traders
  { name: 'traders', root: 'traders', optional: false, fields: ['id name normalizedName imageLink'] },
  {
    name: 'traders.levels',
    root: 'traders',
    optional: true,
    fields: ['id levels { level requiredPlayerLevel requiredReputation requiredCommerce }'],
  },

  // Hideout
  {
    name: 'hideout',
    root: 'hideoutStations',
    optional: false,
    fields: [
      `id name normalizedName imageLink levels { level constructionTime
         itemRequirements { item { ${ITEM} } count }
         stationLevelRequirements { station { id } level } }`,
    ],
  },
  {
    name: 'hideout.foundInRaid',
    root: 'hideoutStations',
    optional: true,
    fields: ['id levels { level itemRequirements { item { id } attributes { type name value } } }'],
  },
  {
    name: 'hideout.skills',
    root: 'hideoutStations',
    optional: true,
    fields: ['id levels { level skillRequirements { name level } }'],
  },
  {
    name: 'hideout.traders',
    root: 'hideoutStations',
    optional: true,
    fields: [
      'id levels { level traderRequirements { trader { id } value } }',
      'id levels { level traderRequirements { trader { id } level } }',
    ],
  },

  // Maps
  { name: 'maps', root: 'maps', optional: false, fields: ['id name normalizedName'] },
  { name: 'maps.info', root: 'maps', optional: true, fields: ['id description wiki raidDuration players'] },
  {
    name: 'maps.access',
    root: 'maps',
    optional: true,
    fields: [`id minPlayerLevel maxPlayerLevel accessKeys { ${ITEM} }`],
  },
  {
    name: 'maps.bosses',
    root: 'maps',
    optional: true,
    fields: ['id bosses { boss { name normalizedName } spawnChance spawnLocations { name chance } }'],
  },
  { name: 'maps.extracts', root: 'maps', optional: true, fields: [`id extracts { id name faction position { ${POS} } }`] },
  {
    name: 'maps.transits',
    root: 'maps',
    optional: true,
    fields: [`id transits { id description map { id } conditions position { ${POS} } }`],
  },
  {
    name: 'maps.locks',
    root: 'maps',
    optional: true,
    fields: [`id locks { lockType key { ${ITEM} } needsPower position { ${POS} } }`],
  },
  { name: 'maps.switches', root: 'maps', optional: true, fields: [`id switches { id name switchType position { ${POS} } }`] },
  { name: 'maps.hazards', root: 'maps', optional: true, fields: [`id hazards { hazardType name position { ${POS} } }`] },
  { name: 'maps.btrStops', root: 'maps', optional: true, fields: [`id btrStops { name position { ${POS} } }`] },
  {
    name: 'maps.stashes',
    root: 'maps',
    optional: true,
    fields: [`id lootContainers { lootContainer { id name } position { ${POS} } }`],
  },
];

/** tarkov.dev has no Swedish; game texts are fetched in English and the UI is translated. */
export const DATA_LANG = 'en';

export function rootArgs(mode: GameMode): string {
  return `lang: ${DATA_LANG}, gameMode: ${mode === 'pve' ? 'pve' : 'regular'}`;
}

export function buildQuery(part: QueryPart, fields: string, mode: GameMode): string {
  const compact = fields.replace(/\s+/g, ' ').trim();
  return `{ ${part.root}(${rootArgs(mode)}) { ${compact} } }`;
}
