/**
 * Earlier seasons: when a new season starts, the seasonal character starts over, and the old progress
 * is kept here to look back at or bring back. Saved in this browser beside the progress (not in the
 * exported file).
 */
import type { GameMode } from '../data/types.ts';
import { sanitizeProfile, type Profile } from './profile.ts';

export const ARCHIVE_KEY = 'tarkovfieldbook.archive';
/** The oldest seasons go when there are more than this. */
const MAX_ARCHIVED = 12;

export interface ArchivedProfile {
  id: string;
  mode: GameMode;
  /** When it was archived (ISO). */
  at: string;
  profile: Profile;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Accepts anything (saved data) and keeps only valid entries, newest first. */
export function sanitizeArchive(value: unknown): ArchivedProfile[] {
  if (!Array.isArray(value)) return [];
  const out: ArchivedProfile[] = [];
  for (const entry of value) {
    if (!isObject(entry) || typeof entry.id !== 'string' || !/^[\w-]{1,40}$/.test(entry.id)) continue;
    if (entry.mode !== 'pvp' && entry.mode !== 'pve' && entry.mode !== 'seasonal') continue;
    if (typeof entry.at !== 'string' || Number.isNaN(Date.parse(entry.at))) continue;
    out.push({ id: entry.id, mode: entry.mode, at: entry.at, profile: sanitizeProfile(entry.profile) });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_ARCHIVED);
}

export function readArchive(): ArchivedProfile[] {
  try {
    return sanitizeArchive(JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

function writeArchive(list: ArchivedProfile[]) {
  try {
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(list.slice(0, MAX_ARCHIVED)));
  } catch {
    // Storage refused (a private window keeps nothing): the undo toast is the only way back then.
  }
}

/** Adds a profile to the archive and returns its entry. */
export function archiveProfile(profile: Profile, mode: GameMode, now = new Date()): ArchivedProfile {
  const entry: ArchivedProfile = { id: `${mode}-${now.getTime().toString(36)}`, mode, at: now.toISOString(), profile };
  writeArchive([entry, ...readArchive()]);
  return entry;
}

export function removeArchived(id: string) {
  writeArchive(readArchive().filter((x) => x.id !== id));
}

/** Puts an entry back (an undo). */
export function restoreArchived(entry: ArchivedProfile) {
  writeArchive(sanitizeArchive([entry, ...readArchive().filter((x) => x.id !== entry.id)]));
}
