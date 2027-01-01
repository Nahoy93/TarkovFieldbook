/**
 * Game data, as `scripts/fetch-data.ts` writes it to `public/data/<mode>.json` from the Escape from
 * Tarkov Wiki. Ids are made from the wiki's page titles; texts are the wiki's (English).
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

/** The status of the other quest that unlocks a quest: 'complete', 'active' (accepted) or 'failed'. */
export type RequirementStatus = string;

export interface TaskRequirement {
  taskId: string;
  status: RequirementStatus[];
  /** The quest comes this many minutes after the other one (wiki: "(+6hr)", "(+10-15min)"). Not checked. */
  delay?: { min: number; max?: number };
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
  /** What to hand over when the wiki names no item page (any items of a category or brand), in its words: counted as an item of its own. */
  itemText?: string;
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

/** What a Gunsmith quest asks of the weapon ("45 or greater ergonomics", "A silencer", a named part). */
export interface WeaponSpec {
  kind:
    | 'durability'
    | 'ergonomics'
    | 'recoil'
    | 'sightingRange'
    | 'weight'
    | 'size'
    | 'magazine'
    | 'silencer'
    | 'tacticalDevice'
    | 'foregrip'
    | 'part'
    | 'other';
  /** The wiki's line (English). */
  text: string;
  /** '>=', '<=', '>' or '<'; durability is an exact value. Weight is in kg, size in cells. */
  compare?: string;
  value?: number;
  /** "A magazine with a capacity of 10 or no magazine". */
  orNone?: boolean;
  /** 'part': the parts the line names (usually one, "A + B" when they go together). */
  parts?: ItemRef[];
  /** 'part': the colour it must have ("Black"). */
  variant?: string;
}

/** A part of the wiki's example build and who sells it ("LL1 (Barter)", "LL4"). */
export interface ShoppingRow {
  item: ItemRef;
  variant?: string;
  sellers: { traderId?: string; trader: string; offers: string[] }[];
}

/** A Gunsmith quest's weapon, its specifications and the wiki's example build. */
export interface WeaponBuild {
  weapon: ItemRef;
  specs: WeaponSpec[];
  /** Notes on the specifications and the example build (English). */
  notes: string[];
  /** The example build's parts; a heading ("OR", "Magazine - You only need one of the below") groups alternatives. */
  shopping: (ShoppingRow | { heading: string })[];
  /** Pictures of the example build (the modding screen, the inspect view); `thumb` is a smaller copy. */
  pictures: { url: string; thumb: string }[];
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
  /** A choice in the game: once one of these quests is done, this one can no longer be done. */
  exclusive?: string[];
  notes?: WikiNote[];
  /** Gunsmith quests: the weapons to modify and what they must have. */
  weaponBuilds?: WeaponBuild[];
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

/** An extract or a transit, as the map's wiki page describes it. Texts are the wiki's (English). */
export interface MapExit {
  name: string;
  /** What it takes to use it; missing when nothing. */
  requirement?: string;
  /** Where it is, and other notes. */
  note?: string;
  /** False when it is not always open (for some faction). */
  always?: false;
  singleUse?: true;
  /** A picture of the place. */
  image?: string;
}

export interface GameMap extends Ref {
  description?: string;
  wiki?: string;
  raidDuration?: number;
  /** As the wiki writes it ("10-12", "Level <21: 9-10 Level 21+: 9-12"). */
  players?: string;
  /** The wiki gives no spawn chances, so `chance` (0–1) is usually missing. */
  bosses: { name: string; chance?: number; followers?: string; location?: string }[];
  extracts: (MapExit & { faction: 'pmc' | 'scav' | 'shared' })[];
  transits: (MapExit & { toMapId: string | null })[];
  /** Keys that open something on the map; `quest` when a quest needs the key. */
  keys: (ItemRef & { quest?: true })[];
  /** Pictures of the map from the wiki (3D maps, the in-game map): `thumb` is a smaller copy. */
  pictures: { title: string; url: string; thumb: string }[];
  /** The wiki's interactive map, and how many locked doors and hidden caches it marks. */
  interactive?: { url: string; locked: number; caches: number };
  /** Seasonal mode: how the map differs there, per the wiki (English). */
  notes?: WikiNote[];
}

export interface DataMeta {
  mode: GameMode;
  fetchedAt: string;
  /** 'fixtures': the sample pages in fixtures/, not real game data. */
  source: 'wiki' | 'fixtures';
  lang: string;
  counts: { tasks: number; traders: number; stations: number; maps: number };
  /** Optional parts of the snapshot: 'ok', or the error that made it fall back. */
  parts: Record<string, string>;
  /** What changed in the quests, for each day of the last 14 that something did, newest first. */
  changes?: DataChanges[];
  /** How quests are compared for `changes`: a deploy compares only with data made the same way. */
  changesFormat?: number;
}

/** What about a quest changed: its objectives, level, the quests before it, loyalty or reputation, map, trader or name. */
export type QuestChange = 'objectives' | 'level' | 'requires' | 'loyalty' | 'map' | 'trader' | 'name';

/** A quest in the list of changes, with its name, since a removed quest is no longer in the data. */
export interface ChangedQuest {
  id: string;
  name: string;
  what?: QuestChange[];
}

/** What a day's data changed compared with the day before. */
export interface DataChanges {
  /** YYYY-MM-DD. */
  date: string;
  added: ChangedQuest[];
  changed: ChangedQuest[];
  removed: ChangedQuest[];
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

/** What a marker of the wiki's interactive maps shows. */
export type MarkerKind =
  | 'exit'
  | 'scavExit'
  | 'sharedExit'
  | 'transit'
  | 'pmcSpawn'
  | 'scavSpawn'
  | 'sniper'
  | 'boss'
  | 'cultist'
  | 'raider'
  | 'locked'
  | 'key'
  | 'keycard'
  | 'cache'
  | 'loot'
  | 'quest'
  | 'switch'
  | 'gun'
  | 'container';

/**
 * A marker of the wiki's interactive map. `x` and `y` count from the top left corner of the map's
 * picture, in the map's units (MapPlan width and height). Texts are the wiki's (English).
 */
export interface MapMarker {
  kind: MarkerKind;
  x: number;
  y: number;
  title: string;
  text?: string;
  /** A picture of the place. */
  image?: string;
}

/**
 * The map of a location: the wiki's interactive map (its picture and what it marks), or, where the
 * wiki has none, a map made by hand from a picture of the location's page (`hand`).
 */
export interface MapPlan {
  mapId: string;
  /** The map's picture, full size. */
  image: string;
  width: number;
  height: number;
  /** The wiki's interactive map page; none for a map made by hand. */
  wiki?: string;
  /**
   * A map made by hand, for a location the wiki has no interactive map of (scripts/data/hand-maps.json):
   * the heading of the picture on the wiki's page ("Ingame Map"), when the quests' places were set on
   * it (YYYY-MM-DD), and what the picture shows and leaves out (English). It has no markers.
   */
  hand?: { picture: string; made: string; note?: string };
  markers: MapMarker[];
  /** The wiki lists hidden caches on this map but marks them on no map (Reserve). */
  cachesUnmarked?: boolean;
  /** How a position in the game becomes a point on the picture; maps without it show no position. */
  position?: MapPosition;
  /** Where cultists appear, from the wiki's page Cultists. */
  cultists?: CultistAreas;
}

/**
 * Where cultists appear on a map, from the wiki's page Cultists (scripts/data/cultist-areas.json).
 * Texts are the page's (English).
 */
export interface CultistAreas {
  /** Who appears and where. */
  text: string;
  /** When they appear. */
  when: string;
  /** Circles in the map's units, placed from the page's picture. None: anywhere on the map. */
  areas: CultistArea[];
  /** The page's picture of this map, which marks the areas. */
  picture?: string;
}

export interface CultistArea {
  x: number;
  y: number;
  r: number;
  title: string;
}

/**
 * How a position in the game (x and z, in metres) becomes a point on a map's picture: x is mirrored
 * when `flip` is set, then px = a·x − b·z + tx and py = b·x + a·z + ty (scripts/data/map-positions.json).
 */
export interface MapPosition {
  flip: boolean;
  a: number;
  b: number;
  tx: number;
  ty: number;
  /** How far apart the game and the picture were at the extracts it was made from, in metres. */
  error: number;
}

/** A picture from a quest page's guide; captions are the wiki's (English). */
export interface QuestPicture {
  url: string;
  caption?: string;
  /** The guide's subsection it is in ("First spawn", "Customs"). */
  section?: string;
  /** The map the subsection names. */
  mapId?: string;
}

/**
 * Where a quest takes you on a map, found through the wiki's markers: the door its key opens, where
 * its key lies, where the boss or enemies it asks for spawn, the extract or transit it names, the
 * switch or item it names; or a place that a guide picture of the quest marks.
 */
export interface QuestPin {
  mapId: string;
  x: number;
  y: number;
  /** Why the quest is here: a marker of the wiki (a door, a key …), or a place a guide picture marks. */
  reason: 'door' | 'key' | 'boss' | 'enemy' | 'extract' | 'transit' | 'item' | 'switch' | 'marked';
  /** The marker's title ("Dorm room 314", "ZB-1011"), or the caption of the guide picture. */
  title: string;
  /** Index of the objective in the task's list; missing for a key the quest needs as a whole. */
  objective?: number;
  /** The objectives a place is for when it is for several, approved by hand (scripts/data/objective-places.json). */
  objectives?: number[];
  text?: string;
  /** The marker's picture, or the guide picture that marks the place. */
  image?: string;
  /** For a marked place: the radius of the mark, in the map's units. */
  r?: number;
}

/**
 * public/data/maps.json: the interactive maps, and the quests' pictures and places, by task id. The
 * same file serves every mode; the app loads it when the map opens.
 */
export interface MapData {
  fetchedAt: string;
  source: 'wiki' | 'fixtures';
  plans: MapPlan[];
  pictures: Record<string, QuestPicture[]>;
  pins: Record<string, QuestPin[]>;
  /** When the places made by hand were last checked (YYYY-MM-DD): the guide pictures' places, and hidden caches by map. */
  checked?: { guidePlaces?: string; caches?: Record<string, string> };
}

/** One item of a craft or trade: by id, the item's name and icon are in ItemData.items. */
export interface TradeItem {
  id: string;
  count: number;
  /** A tool the craft gives back. */
  tool?: true;
}

/** What unlocks a craft or a trade besides the station's or trader's level, per the wiki. */
export interface TradeUnlock {
  /** Any one of these quests, done ('complete') or accepted ('active'). */
  taskIds?: string[];
  status?: 'complete' | 'active';
  /** A story chapter the player must have reached (the wiki's name). */
  chapter?: string;
  /** Anything else, in the wiki's words (English). */
  note?: string;
}

export interface Craft {
  stationId: string;
  /** Missing for the Bitcoin farm, which the wiki lists without a level. */
  level?: number;
  /** Seconds; missing when the wiki gives no time. */
  time?: number;
  needs: TradeItem[];
  gives: TradeItem;
  unlock?: TradeUnlock;
  /** The station needs power for the whole craft. */
  power?: true;
}

export interface Barter {
  traderId: string;
  level: number;
  needs: TradeItem[];
  gives: TradeItem;
  unlock?: TradeUnlock;
}

/**
 * Where items are found, and how they are crafted and traded (public/data/items.json), shared by
 * the modes: from the item pages' "Location" sections and the Crafts and Barter trades pages.
 */
export interface ItemData {
  fetchedAt: string;
  source: 'wiki' | 'fixtures';
  /** Every item the crafts, trades and places name. */
  items: Record<string, ItemRef>;
  /** Item id → where its page says it is found: containers and places (the wiki's names, English). */
  found: Record<string, string[]>;
  crafts: Craft[];
  barters: Barter[];
}

export interface GameData {
  meta: DataMeta;
  tasks: Task[];
  traders: Trader[];
  hideout: HideoutStation[];
  maps: GameMap[];
  /** Running events and the current season (seasonal mode), from the wiki. */
  events?: GameEvent[];
}
