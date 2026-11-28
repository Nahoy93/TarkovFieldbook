/**
 * Normalized game data, as written by `scripts/fetch-data.ts` to `public/data/<mode>.json`.
 * The app only depends on these shapes, never on the raw tarkov.dev API response.
 */

/** 'seasonal' is the seasonal PvP mode: the PvP data plus the season's own quests and events from the wiki. */
export type GameMode = 'pvp' | 'pve' | 'seasonal';
export type Faction = 'usec' | 'bear';

export interface Ref {
  id: string;
  name: string;
}

export interface ItemRef extends Ref {
  shortName?: string;
  icon?: string;
}

export interface Position {
  x: number;
  y: number;
  z: number;
}

export interface Zone {
  id: string;
  mapId: string | null;
  position?: Position;
  outline?: Position[];
  top?: number;
  bottom?: number;
}

/** Status values from tarkov.dev: 'complete', 'active' or 'failed'. */
export type RequirementStatus = string;

export interface TaskRequirement {
  taskId: string;
  status: RequirementStatus[];
}

export interface TraderRequirement {
  traderId: string;
  type: string;
  compare: string;
  value: number;
}

/**
 * An unlock condition the data names but cannot check. Since patch 1.1 many side quests wait for a
 * game counter that completing more of the trader's quests raises (type 'globalVariable', unlocked
 * at `value`), and a few for a choice in a trader dialogue (type 'dialogue').
 */
export interface ProgressRequirement {
  type: string;
  variableId?: string;
  compare?: string;
  value?: number;
  traderIds: string[];
  /**
   * What the counter counts, from the wiki: completed quests of this trader's loyalty tier
   * ("LL2 quests completed: 3"). Without it the requirement cannot be checked.
   */
  tier?: { traderId: string; level: number };
}

export interface TaskKeys {
  mapId: string | null;
  keys: ItemRef[];
}

export interface Objective {
  id: string;
  type: string;
  description: string;
  optional: boolean;
  mapIds: string[];
  items?: ItemRef[];
  count?: number;
  foundInRaid?: boolean;
  questItem?: ItemRef;
  markerItem?: ItemRef;
  zones?: Zone[];
  locations?: { mapId: string | null; positions: Position[] }[];
}

export interface Rewards {
  xp: number;
  standing: { traderId: string; value: number }[];
  items: { item: ItemRef; count: number }[];
  offers: { traderId: string; level: number; item: ItemRef }[];
  skills: { name: string; level: number }[];
  traders: Ref[];
  /** Reward lines from the wiki that have no structured form (wiki-only quests). */
  other?: string[];
}

/**
 * A condition the wiki lists that the data cannot check: a game edition, how the quest differs in
 * the seasonal mode, a previous quest that is not in the data, or another requirement as the wiki
 * words it (English).
 */
export interface WikiNote {
  kind: 'edition' | 'seasonalChange' | 'previous' | 'previousAny' | 'text';
  text: string;
  /** 'previousAny': the quests, one of which unlocks this one (names can contain commas). */
  quests?: string[];
  /** 'previousAny': the ids of those quests that are in the snapshot. */
  taskIds?: string[];
}

/**
 * A field where the wiki and tarkov.dev disagree; values are short display texts. Quest fields:
 * trader, level, previous, loyalty, counter, maps, faction, kappa. Map fields: duration, players,
 * extractsPmc, extractsScav, bosses, transits (values: what only that source lists). Hideout
 * fields: items, time, stations, traders, skills (values: what only that source lists).
 */
export interface WikiDiff {
  field: string;
  wiki: string;
  tarkovDev: string;
}

export interface Task {
  id: string;
  name: string;
  slug?: string;
  traderId: string;
  mapId: string | null;
  minLevel: number;
  faction: 'any' | Faction;
  kappa: boolean;
  lightkeeper: boolean;
  wiki?: string;
  image?: string;
  requires: TaskRequirement[];
  traderRequirements: TraderRequirement[];
  progress: ProgressRequirement[];
  keys: TaskKeys[];
  objectives: Objective[];
  rewards: Rewards;
  /** Loyalty tier on the wiki ("LL requirement"); completed quests of a tier count toward its counter. */
  tier?: number;
  /** 'wiki' for event and season quests that tarkov.dev does not have; their texts are the wiki's (English). */
  source?: 'wiki';
  notes?: WikiNote[];
  /** Where the wiki says something else than tarkov.dev. */
  diffs?: WikiDiff[];
}

export interface TraderLevel {
  level: number;
  playerLevel?: number;
  reputation?: number;
  commerce?: number;
}

export interface Trader extends Ref {
  slug?: string;
  image?: string;
  levels: TraderLevel[];
}

export interface HideoutItemRequirement {
  item: ItemRef;
  count: number;
  foundInRaid?: boolean;
}

export interface HideoutLevel {
  level: number;
  constructionTime: number;
  items: HideoutItemRequirement[];
  stations: { stationId: string; level: number }[];
  skills: { name: string; level: number }[];
  traders: { traderId: string; level: number }[];
}

export interface HideoutStation extends Ref {
  slug?: string;
  image?: string;
  levels: HideoutLevel[];
}

export interface MapPoint {
  id?: string;
  name: string;
  position?: Position;
}

export interface GameMap extends Ref {
  slug?: string;
  description?: string;
  wiki?: string;
  raidDuration?: number;
  players?: string;
  minLevel?: number;
  maxLevel?: number;
  accessKeys: ItemRef[];
  bosses: {
    name: string;
    slug?: string;
    chance: number;
    locations: { name: string; chance: number }[];
    /** Followers that spawn with the boss (the Goons, guards). */
    escorts?: string[];
  }[];
  extracts: (MapPoint & { faction: string })[];
  transits: (MapPoint & { toMapId: string | null; conditions?: string })[];
  locks: (MapPoint & { lockType?: string; key?: ItemRef; needsPower?: boolean })[];
  switches: (MapPoint & { switchType?: string })[];
  hazards: (MapPoint & { hazardType?: string })[];
  btrStops: MapPoint[];
  /** Hidden stashes such as buried barrel caches and ground caches. */
  stashes: MapPoint[];
  /** Seasonal mode: how the map differs there, per the wiki (English). */
  notes?: WikiNote[];
}

export interface DataMeta {
  mode: GameMode;
  fetchedAt: string;
  source: 'tarkov.dev' | 'fixtures';
  lang: string;
  counts: { tasks: number; traders: number; stations: number; maps: number };
  /** Optional parts of the snapshot: 'ok', or the error that made it fall back. */
  parts: Record<string, string>;
}

/** An event or season that runs now, per the wiki, with its quests in this snapshot. */
export interface GameEvent {
  id: string;
  name: string;
  kind: 'event' | 'season';
  /** ISO dates (YYYY-MM-DD). Events usually have no announced end. */
  start?: string;
  end?: string;
  wiki: string;
  taskIds: string[];
  /** Only in the seasonal PvP mode. */
  seasonalOnly: boolean;
  /** What the event changes, or the season's rules for everyone (English, from the wiki). */
  changes?: string[];
}

/** What the wiki added to the snapshot, for the data check in the app. */
export interface WikiSummary {
  fetchedAt: string;
  /** tarkov.dev quests matched to a wiki quest page. */
  matched: number;
  /** tarkov.dev quests without a wiki quest page. */
  unmatched: string[];
  /** tarkov.dev quests the wiki marks as removed from the game; they are left out of the snapshot. */
  removed: string[];
  /** Seasonal mode: quests that cannot be obtained there, per the wiki; also left out. */
  notInSeason?: string[];
  /** Map and hideout differences; quest differences are on the tasks (Task.diffs). */
  maps: { mapId: string; diffs: WikiDiff[] }[];
  hideout: { stationId: string; level: number; diffs: WikiDiff[] }[];
}

export interface GameData {
  meta: DataMeta;
  tasks: Task[];
  traders: Trader[];
  hideout: HideoutStation[];
  maps: GameMap[];
  /** Running events and the current season (seasonal mode), from the wiki. */
  events?: GameEvent[];
  wiki?: WikiSummary;
}
