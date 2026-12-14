import type { Faction, GameMode } from '../data/types.ts';
import type { TaskMark } from '../domain/quests.ts';
import { DECISIONS, isEnding } from '../data/story.ts';
import { emptyStory, type StoryProgress } from '../domain/story.ts';
import { DEFAULT_THEME, isTheme, type ThemeId } from '../theme/themes.ts';
import { migrateState } from './legacy.ts';

export type Lang = 'sv' | 'en';
export const LANGS: Lang[] = ['sv', 'en'];
export const MODES: GameMode[] = ['pvp', 'pve', 'seasonal'];
/** How sharp the map pictures load: 2048 or 4096 pixels wide. */
export type MapQuality = 'fast' | 'sharp';
export const QUALITIES: MapQuality[] = ['fast', 'sharp'];
/** Where progress came from when it was not entered by hand. */
export type ProfileSource = 'demo' | 'logs';
export const MAX_LEVEL = 79;
const MAX_STATION_LEVEL = 10;
const MAX_TRADER_LEVEL = 10;
const MAX_ITEM_COUNT = 10_000_000;
/** The highest level a character skill reaches in the game. */
export const MAX_SKILL_LEVEL = 51;

/** Progress for one game mode. PvP, PvE and the seasonal mode are tracked separately (separate characters). */
export interface Profile {
  faction: Faction | null;
  level: number;
  tasks: Record<string, TaskMark>;
  hideout: Record<string, number>;
  /** Loyalty level per trader id. A trader that is not listed is at level 1. */
  traders: Record<string, number>;
  /** Collected count per item need key (see ItemNeed.key). */
  items: Record<string, number>;
  /** The chosen ending, the story choices made and the boxes ticked on the Story page. */
  story: StoryProgress;
  /** Ticked objectives of quests not done yet, by objective id. */
  objectives: Record<string, true>;
  /** Quests the player has started (accepted from the trader) and not finished, by quest id. */
  started: Record<string, true>;
  /**
   * Character skill levels by the wiki's skill name ("Endurance"), as far as the player entered them.
   * Once one is entered, the hideout counts its skill requirements.
   */
  skills: Record<string, number>;
  /**
   * Countdowns the player started, by `build:<station>` (a level being built) or `craft:<station>`
   * (something being made). One of each per station, as in the game.
   */
  timers: Record<string, Timer>;
  /** The example profile, or progress read from the game's logs. */
  source?: ProfileSource;
  /** The game account the logs named. */
  accountId?: string;
}

/** A countdown: when it is done, and what it counts down. */
export interface Timer {
  /** When it is done, as an ISO time. */
  doneAt: string;
  /** The level being built (a build). */
  level?: number;
  /** What is being made, as the player wrote it (a craft). */
  name?: string;
  /** The player was told it is done: a notification, or a message in the app. */
  told?: true;
}

export type TimerKind = 'build' | 'craft';
export const timerKey = (kind: TimerKind, stationId: string) => `${kind}:${stationId}`;
/** The kind and station of a timer's key, or null for a key that is not one. */
export function parseTimerKey(key: string): { kind: TimerKind; station: string } | null {
  const match = /^(build|craft):([\w.-]{1,80})$/.exec(key);
  return match ? { kind: match[1] as TimerKind, station: match[2] } : null;
}
/** The longest a craft name can be. */
export const MAX_TIMER_NAME = 60;

export interface Settings {
  lang: Lang;
  theme: ThemeId;
  mode: GameMode;
  quality: MapQuality;
  /** The introduction was shown (or the player had progress before it existed). */
  onboarded: boolean;
}

export interface SavedState {
  settings: Settings;
  profiles: Record<GameMode, Profile>;
}

export const EXPORT_APP = 'tarkovfieldbook';
/** Version 1 used tarkov.dev's ids, version 2 the wiki's (see legacy.ts). Saved state has the same versions. */
export const EXPORT_VERSION = 2;

export const emptyProfile = (): Profile => ({
  faction: null,
  level: 1,
  tasks: {},
  hideout: {},
  traders: {},
  items: {},
  story: emptyStory(),
  objectives: {},
  started: {},
  skills: {},
  timers: {},
});

export function defaultLang(): Lang {
  const language = typeof navigator === 'undefined' ? '' : navigator.language;
  return language.toLowerCase().startsWith('sv') ? 'sv' : 'en';
}

export const defaultSettings = (): Settings => ({ lang: defaultLang(), theme: DEFAULT_THEME, mode: 'pvp', quality: 'fast', onboarded: false });

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function clampLevel(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 1;
  return Math.min(MAX_LEVEL, Math.max(1, n));
}

function counts(value: unknown, max: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObject(value)) return out;
  for (const [key, n] of Object.entries(value)) {
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[key] = Math.min(max, Math.floor(n));
  }
  return out;
}

/** Ids that are on (objectives ticked, quests started). */
function flags(value: unknown): Record<string, true> {
  const out: Record<string, true> = {};
  if (!isObject(value)) return out;
  for (const [id, on] of Object.entries(value)) if (on === true && /^[\w:.-]{1,120}$/.test(id)) out[id] = true;
  return out;
}

/** Countdowns with a valid key and time; a build needs its level. */
function timers(value: unknown): Record<string, Timer> {
  const out: Record<string, Timer> = {};
  if (!isObject(value)) return out;
  for (const [key, v] of Object.entries(value)) {
    const at = parseTimerKey(key);
    if (!at || !isObject(v) || typeof v.doneAt !== 'string') continue;
    const time = Date.parse(v.doneAt);
    if (Number.isNaN(time)) continue;
    const timer: Timer = { doneAt: new Date(time).toISOString() };
    if (at.kind === 'build') {
      if (typeof v.level !== 'number' || !Number.isInteger(v.level) || v.level < 1 || v.level > MAX_STATION_LEVEL) continue;
      timer.level = v.level;
    }
    const name = at.kind === 'craft' && typeof v.name === 'string' ? v.name.trim().slice(0, MAX_TIMER_NAME).trim() : '';
    if (name) timer.name = name;
    if (v.told === true) timer.told = true;
    out[key] = timer;
  }
  return out;
}

/** Accepts anything (saved data, an imported file) and keeps only valid values. */
export function sanitizeProfile(value: unknown): Profile {
  if (!isObject(value)) return emptyProfile();
  const tasks: Record<string, TaskMark> = {};
  if (isObject(value.tasks)) {
    for (const [id, mark] of Object.entries(value.tasks)) if (mark === 'done' || mark === 'failed') tasks[id] = mark;
  }
  const objectives = flags(value.objectives);
  const started = flags(value.started);
  // A quest that is done or failed is no longer under way.
  for (const id of Object.keys(started)) if (tasks[id]) delete started[id];
  const skills: Record<string, number> = {};
  for (const [name, level] of Object.entries(counts(value.skills, MAX_SKILL_LEVEL))) if (/^[\w .'-]{1,40}$/.test(name)) skills[name] = level;
  const profile: Profile = {
    faction: value.faction === 'usec' || value.faction === 'bear' ? value.faction : null,
    level: clampLevel(value.level),
    tasks,
    hideout: counts(value.hideout, MAX_STATION_LEVEL),
    traders: Object.fromEntries(Object.entries(counts(value.traders, MAX_TRADER_LEVEL)).filter(([, level]) => level > 1)),
    items: counts(value.items, MAX_ITEM_COUNT),
    story: sanitizeStory(value.story),
    objectives,
    started,
    skills,
    timers: timers(value.timers),
  };
  if (value.source === 'demo' || value.source === 'logs') profile.source = value.source;
  if (typeof value.accountId === 'string' && /^\d{1,20}$/.test(value.accountId)) profile.accountId = value.accountId;
  return profile;
}

export function sanitizeStory(value: unknown): StoryProgress {
  if (!isObject(value)) return emptyStory();
  const choices: Record<string, string> = {};
  if (isObject(value.choices)) {
    for (const d of DECISIONS) {
      const option = value.choices[d.id];
      if (d.options.some((o) => o.id === option)) choices[d.id] = option as string;
    }
  }
  const checks: Record<string, true> = {};
  if (isObject(value.checks)) {
    for (const [key, on] of Object.entries(value.checks)) if (on === true && /^(ch|ev|rq):[\w:-]{1,80}$/.test(key)) checks[key] = true;
  }
  return { goal: isEnding(value.goal) ? value.goal : null, choices, checks };
}

export function sanitizeSettings(value: unknown, fallback: Settings): Settings {
  if (!isObject(value)) return fallback;
  return {
    lang: LANGS.includes(value.lang as Lang) ? (value.lang as Lang) : fallback.lang,
    theme: isTheme(value.theme) ? value.theme : fallback.theme,
    mode: MODES.includes(value.mode as GameMode) ? (value.mode as GameMode) : fallback.mode,
    quality: QUALITIES.includes(value.quality as MapQuality) ? (value.quality as MapQuality) : fallback.quality,
    // Settings saved before the introduction existed belong to a player who already uses the app.
    onboarded: typeof value.onboarded === 'boolean' ? value.onboarded : true,
  };
}

export function sanitizeState(value: unknown, fallback: Settings = defaultSettings()): SavedState {
  const source = isObject(value) ? value : {};
  const profiles = isObject(source.profiles) ? source.profiles : {};
  return {
    settings: sanitizeSettings(source.settings, fallback),
    profiles: {
      pvp: sanitizeProfile(profiles.pvp),
      pve: sanitizeProfile(profiles.pve),
      seasonal: sanitizeProfile(profiles.seasonal),
    },
  };
}

export function exportState(state: SavedState, now = new Date()): string {
  return JSON.stringify(
    { app: EXPORT_APP, version: EXPORT_VERSION, exportedAt: now.toISOString(), ...state },
    null,
    2,
  );
}

export type ImportResult = { ok: true; state: SavedState } | { ok: false; error: 'json' | 'format' };

export async function parseImport(text: string, fallback: Settings): Promise<ImportResult> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (!isObject(value) || value.app !== EXPORT_APP || !isObject(value.profiles)) return { ok: false, error: 'format' };
  const state = sanitizeState(value, fallback);
  const version = typeof value.version === 'number' ? value.version : 1;
  return { ok: true, state: version < 2 ? await migrateState(state) : state };
}

/* ---------- Undo one change at a time ---------- */

/** The parts of a profile a mark changes, keyed by id. */
const KEYED = ['tasks', 'hideout', 'traders', 'items', 'objectives', 'started', 'skills', 'timers'] as const;
type Keyed = (typeof KEYED)[number];

/** One value to put back: a keyed entry (`undefined` removes it) or the faction or level. */
export type ProfilePatch =
  | { field: Keyed; key: string; value: unknown }
  | { field: 'faction'; value: Profile['faction'] }
  | { field: 'level'; value: number };

/**
 * What undoes the change from `before` to `after`: only the entries that changed, so undoing an older
 * change keeps everything done since then.
 */
export function undoPatches(before: Profile, after: Profile): ProfilePatch[] {
  const out: ProfilePatch[] = [];
  if (before.faction !== after.faction) out.push({ field: 'faction', value: before.faction });
  if (before.level !== after.level) out.push({ field: 'level', value: before.level });
  for (const field of KEYED) {
    const a = before[field] as Record<string, unknown>;
    const b = after[field] as Record<string, unknown>;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[key] !== b[key]) out.push({ field, key, value: a[key] });
  }
  return out;
}

export function applyPatches(profile: Profile, patches: ProfilePatch[]): Profile {
  let next = profile;
  for (const p of patches) {
    if (p.field === 'faction') next = { ...next, faction: p.value };
    else if (p.field === 'level') next = { ...next, level: p.value };
    else {
      const record: Record<string, unknown> = { ...next[p.field] };
      if (p.value === undefined) delete record[p.key];
      else record[p.key] = p.value;
      next = { ...next, [p.field]: record };
    }
  }
  return next;
}
