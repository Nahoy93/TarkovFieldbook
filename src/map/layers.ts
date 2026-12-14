import type { MarkerKind, QuestPin } from '../data/types.ts';

/** The map's layers: the active quests' pins, and the wiki's markers grouped by what they show. */
export type LayerId =
  | 'quests'
  | 'friends'
  | 'pmc'
  | 'scav'
  | 'shared'
  | 'transit'
  | 'boss'
  | 'cultists'
  | 'raiders'
  | 'snipers'
  | 'locked'
  | 'keys'
  | 'caches'
  | 'switches'
  | 'loot'
  | 'spawns'
  | 'containers';

export type Glyph = 'quest' | 'exit' | 'boss' | 'cult' | 'raider' | 'sniper' | 'lock' | 'key' | 'cache' | 'switch' | 'item' | 'spawn' | 'box' | 'photo';

export interface Layer {
  id: LayerId;
  kinds: MarkerKind[];
  glyph: Glyph;
  /** A colour of the theme. */
  color: string;
  /** Shown before the user chooses. */
  on: boolean;
  /** Drawn smaller: layers with many markers. */
  small?: boolean;
}

export const LAYERS: Layer[] = [
  { id: 'quests', kinds: [], glyph: 'quest', color: 'var(--c-quest)', on: true },
  { id: 'friends', kinds: [], glyph: 'quest', color: 'var(--fr0)', on: true },
  { id: 'pmc', kinds: ['exit'], glyph: 'exit', color: 'var(--c-pmc)', on: true },
  { id: 'scav', kinds: ['scavExit'], glyph: 'exit', color: 'var(--c-scav)', on: true },
  { id: 'shared', kinds: ['sharedExit'], glyph: 'exit', color: 'var(--c-shared)', on: true },
  { id: 'transit', kinds: ['transit'], glyph: 'exit', color: 'var(--c-transit)', on: true },
  { id: 'boss', kinds: ['boss'], glyph: 'boss', color: 'var(--c-boss)', on: true },
  { id: 'cultists', kinds: ['cultist'], glyph: 'cult', color: 'var(--c-cult)', on: false },
  { id: 'raiders', kinds: ['raider'], glyph: 'raider', color: 'var(--c-boss)', on: false },
  { id: 'snipers', kinds: ['sniper'], glyph: 'sniper', color: 'var(--c-scav)', on: false },
  { id: 'locked', kinds: ['locked'], glyph: 'lock', color: 'var(--c-key)', on: false },
  { id: 'keys', kinds: ['key', 'keycard'], glyph: 'key', color: 'var(--c-key)', on: false },
  { id: 'caches', kinds: ['cache'], glyph: 'cache', color: 'var(--c-cache)', on: false },
  { id: 'switches', kinds: ['switch'], glyph: 'switch', color: 'var(--c-shared)', on: false },
  { id: 'loot', kinds: ['loot', 'quest'], glyph: 'item', color: 'var(--c-item)', on: false },
  { id: 'spawns', kinds: ['pmcSpawn', 'scavSpawn'], glyph: 'spawn', color: 'var(--mute)', on: false, small: true },
  { id: 'containers', kinds: ['container', 'gun'], glyph: 'box', color: 'var(--khaki)', on: false, small: true },
];

const BY_KIND = new Map(LAYERS.flatMap((layer) => layer.kinds.map((kind) => [kind, layer] as const)));

export const layerOf = (kind: MarkerKind): Layer => BY_KIND.get(kind) ?? LAYERS[LAYERS.length - 1];

export const defaultLayers = (): Set<LayerId> => new Set(LAYERS.filter((l) => l.on).map((l) => l.id));

/** Container titles that name one type in several ways ("Weapon box (6x2)", "Weapon Box (4x4)"). */
const BOX_TYPES: [RegExp, string][] = [
  [/weapon locker/i, 'Weapon locker'],
  [/weapon box/i, 'Weapon box'],
  [/\bsafe\b/i, 'Safe'],
  [/cash register/i, 'Cash register'],
  [/grenade box/i, 'Grenade box'],
  [/toolbox/i, 'Toolbox'],
  [/^jacket\b/i, 'Jacket'],
  [/\bbody\b|^dead scav/i, 'Body'],
];

/**
 * The type of a marker in the containers layer, for its filter: the wiki's title without details in
 * brackets, with one name for a type the wiki writes several ways. Stationary weapons are one type.
 */
export function boxType(marker: { kind: MarkerKind; title: string }): string {
  if (marker.kind === 'gun') return 'Stationary weapon';
  return BOX_TYPES.find(([re]) => re.test(marker.title))?.[1] ?? (marker.title.replace(/\s*\(.*$/, '').trim() || marker.title);
}

/** The glyph of a quest pin by why it is there: a door, a key, a boss … */
export const PIN_GLYPH: Record<QuestPin['reason'], Glyph> = {
  door: 'lock',
  key: 'key',
  boss: 'boss',
  enemy: 'cult',
  extract: 'exit',
  transit: 'exit',
  item: 'item',
  switch: 'switch',
  marked: 'photo',
};

/**
 * Glyphs drawn in a 24 by 24 box around (0, 0), in the marker's colour (currentColor); the "dk"
 * parts take the marker's dark stroke colour. Fixed strings, so they can go into innerHTML.
 */
export const GLYPHS: Record<Glyph, string> = {
  quest:
    '<path d="M0-10.5L10.5 0L0 10.5L-10.5 0Z" fill="currentColor"/><rect x="-1.6" y="-5.8" width="3.2" height="7" rx="1" class="dk"/><circle cy="4.6" r="1.8" class="dk"/>',
  exit: '<rect x="-9" y="-9" width="18" height="18" rx="4" fill="currentColor"/><path d="M-5 0H5M1.5-4L5.5 0L1.5 4" class="dks"/>',
  boss:
    '<path d="M0-10C-6.5-10-10-5.5-10 0C-10 3.5-8 5.5-6 6.5V10H6V6.5C8 5.5 10 3.5 10 0C10-5.5 6.5-10 0-10Z" fill="currentColor"/><circle cx="-4" cy="-0.5" r="2.6" class="dk"/><circle cx="4" cy="-0.5" r="2.6" class="dk"/><path d="M-2 6.5V10M2 6.5V10" class="dks"/>',
  cult: '<path d="M0-11C-6-11-9-4-9 3V10H9V3C9-4 6-11 0-11Z" fill="currentColor"/><ellipse cy="1" rx="4" ry="5" class="dk"/>',
  raider:
    '<path d="M-9.5 4.5C-9.5-4.5-5-9.5 0-9.5S9.5-4.5 9.5 4.5Z" fill="currentColor"/><rect x="-11" y="3.5" width="22" height="4.5" rx="2" fill="currentColor"/><path d="M-5.5-1H5.5" class="dks"/>',
  sniper:
    '<circle r="8" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M0-11V-4M0 4V11M-11 0H-4M4 0H11" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle r="2.2" fill="currentColor"/>',
  lock: '<path d="M-4.5-1.5V-5a4.5 4.5 0 0 1 9 0v3.5" fill="none" stroke="currentColor" stroke-width="2.6"/><rect x="-8" y="-2" width="16" height="11" rx="2" fill="currentColor"/><circle cy="3" r="2" class="dk"/>',
  key: '<circle cx="-4.5" r="5.5" fill="currentColor"/><circle cx="-4.5" r="2" class="dk"/><path d="M0-2H10V2H7.5V5H5V2H0Z" fill="currentColor"/>',
  cache: '<rect x="-9.5" y="-7" width="19" height="14" rx="2" fill="currentColor"/><path d="M-9.5-2H9.5M-3-7V7M3-7V7" class="dks"/>',
  switch:
    '<rect x="-9" y="3" width="18" height="6" rx="2" fill="currentColor"/><path d="M-1 4L4-7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="4.5" cy="-7.5" r="3" fill="currentColor"/>',
  item: '<circle r="8.5" fill="none" stroke="currentColor" stroke-width="3"/><circle r="3.2" fill="currentColor"/>',
  spawn: '<circle r="4.5" fill="currentColor"/><circle r="8.5" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  box: '<rect x="-8.5" y="-6.5" width="17" height="13" rx="1.5" fill="currentColor"/><path d="M-8.5-1.5H8.5M-2-1.5V2H2V-1.5" class="dks"/>',
  photo:
    '<rect x="-10" y="-6" width="20" height="15" rx="3" fill="currentColor"/><path d="M-5-6L-3-9.5H3L5-6Z" fill="currentColor"/><circle cy="1.5" r="4.6" class="dk"/><circle cy="1.5" r="2.2" fill="currentColor"/>',
};

/** A layer's glyph on its dark disc, as in the map, for the layer list. Fixed strings only. */
export const glyphSvg = (glyph: Glyph, color: string) =>
  `<svg viewBox="-13 -13 26 26" style="color:${color}" aria-hidden="true"><circle r="12" fill="rgb(15 17 13 / 0.88)"/><g transform="scale(0.8)">${GLYPHS[glyph]}</g></svg>`;
