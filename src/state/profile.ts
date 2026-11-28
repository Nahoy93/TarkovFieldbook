import type { Faction, GameMode } from '../data/types.ts';
import type { TaskMark } from '../domain/quests.ts';
import { DEFAULT_THEME, isTheme, type ThemeId } from '../theme/themes.ts';
import { migrateState } from './legacy.ts';

export type Lang = 'sv' | 'en';
export const LANGS: Lang[] = ['sv', 'en'];
export const MODES: GameMode[] = ['pvp', 'pve', 'seasonal'];
export const MAX_LEVEL = 79;
const MAX_STATION_LEVEL = 10;
const MAX_TRADER_LEVEL = 10;
const MAX_ITEM_COUNT = 10_000_000;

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
}

export interface Settings {
  lang: Lang;
  theme: ThemeId;
  mode: GameMode;
}

export interface SavedState {
  settings: Settings;
  profiles: Record<GameMode, Profile>;
}

export const EXPORT_APP = 'tarkovfieldbook';
/** Version 1 used tarkov.dev's ids, version 2 the wiki's (see legacy.ts). Saved state has the same versions. */
export const EXPORT_VERSION = 2;

export const emptyProfile = (): Profile => ({ faction: null, level: 1, tasks: {}, hideout: {}, traders: {}, items: {} });

export function defaultLang(): Lang {
  const language = typeof navigator === 'undefined' ? '' : navigator.language;
  return language.toLowerCase().startsWith('sv') ? 'sv' : 'en';
}

export const defaultSettings = (): Settings => ({ lang: defaultLang(), theme: DEFAULT_THEME, mode: 'pvp' });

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

/** Accepts anything (saved data, an imported file) and keeps only valid values. */
export function sanitizeProfile(value: unknown): Profile {
  if (!isObject(value)) return emptyProfile();
  const tasks: Record<string, TaskMark> = {};
  if (isObject(value.tasks)) {
    for (const [id, mark] of Object.entries(value.tasks)) if (mark === 'done' || mark === 'failed') tasks[id] = mark;
  }
  return {
    faction: value.faction === 'usec' || value.faction === 'bear' ? value.faction : null,
    level: clampLevel(value.level),
    tasks,
    hideout: counts(value.hideout, MAX_STATION_LEVEL),
    traders: Object.fromEntries(Object.entries(counts(value.traders, MAX_TRADER_LEVEL)).filter(([, level]) => level > 1)),
    items: counts(value.items, MAX_ITEM_COUNT),
  };
}

export function sanitizeSettings(value: unknown, fallback: Settings): Settings {
  if (!isObject(value)) return fallback;
  return {
    lang: LANGS.includes(value.lang as Lang) ? (value.lang as Lang) : fallback.lang,
    theme: isTheme(value.theme) ? value.theme : fallback.theme,
    mode: MODES.includes(value.mode as GameMode) ? (value.mode as GameMode) : fallback.mode,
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
