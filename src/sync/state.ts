/**
 * What the app keeps about sharing, apart from the progress: this device's link to its own record,
 * the links given to friends, the friends' links (with what their shares said last), and the name
 * friends see. Kept in the browser under `tarkovfieldbook.sync`.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { friendLinks, readFriendPayload, readOwnRoom, readPosition, readRemoved, type FriendLink, type FriendPayload, type OwnRoom, type Removed, type SharedPosition, type Share } from './merge.ts';

/** This device's link to the player's own record, and the version it last had. */
export interface Me {
  id: string;
  token: string;
  key: string;
  version: number;
  syncedAt?: string;
}

export interface Friend extends FriendLink {
  /** What their share said when it was last read. */
  data?: FriendPayload;
  fetchedAt?: string;
  /** Their share is gone: they stopped sharing with this link. */
  gone?: boolean;
}

/**
 * off: no own record. ok: in step. busy: talking to the server. offline: no network. gone: the own
 * record is no longer on the server. error: the server or the record could not be used.
 */
export type SyncStatus = 'off' | 'ok' | 'busy' | 'offline' | 'gone' | 'error';

export interface SyncState {
  name: string;
  me: Me | null;
  /** Changes on this device that its own record does not have yet. */
  dirty: boolean;
  shares: Share[];
  friends: Friend[];
  /** Shares and friends removed, by id, with when (see DevicePayload.removed). */
  removed: Removed;
  /** A fingerprint of what each share last got, so a share is written only when it changes. */
  sent: Record<string, string>;
  /** Where the player is, from their screenshots, for the shares (not for their own devices). */
  position: SharedPosition | null;
  /** Whether friends see the position (on unless the player turns it off). */
  sharePosition: boolean;
  /** Whether the player's own devices show the position to each other (sync/spot.ts; on unless turned off). */
  ownDevices: boolean;
  /** The player's chat room (the same on all their devices), made when they first share with a friend. */
  room: OwnRoom | null;
  status: SyncStatus;
}

export const SYNC_KEY = 'tarkovfieldbook.sync';

export const emptySync = (): SyncState => ({
  name: '',
  me: null,
  dirty: false,
  shares: [],
  friends: [],
  removed: {},
  sent: {},
  position: null,
  sharePosition: true,
  ownDevices: true,
  room: null,
  status: 'off',
});

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Saved sharing state, with only valid values (like the saved progress). */
export function sanitizeSync(value: unknown): Omit<SyncState, 'status'> {
  const empty = emptySync();
  if (!isObject(value)) return empty;
  const me = isObject(value.me) && /^[\w-]{22}$/.test(String(value.me.id)) && /^[\w-]{43}$/.test(String(value.me.key)) && /^[\w-]{22,64}$/.test(String(value.me.token))
    ? {
        id: String(value.me.id),
        token: String(value.me.token),
        key: String(value.me.key),
        version: Number.isInteger(value.me.version) && Number(value.me.version) >= 0 ? Number(value.me.version) : 0,
        ...(typeof value.me.syncedAt === 'string' && { syncedAt: value.me.syncedAt }),
      }
    : null;
  const links = friendLinks(value.friends);
  const saved = Array.isArray(value.friends) ? value.friends.filter(isObject) : [];
  const friends: Friend[] = links.map((link) => {
    const old = saved.find((f) => f.id === link.id) ?? {};
    const data = old.data === undefined ? null : readFriendPayload(old.data);
    return {
      ...link,
      ...(data && { data }),
      ...(typeof old.fetchedAt === 'string' && { fetchedAt: old.fetchedAt }),
      ...(old.gone === true && { gone: true }),
    };
  });
  const shares = Array.isArray(value.shares) ? value.shares : [];
  return {
    name: typeof value.name === 'string' ? value.name.slice(0, 32) : '',
    me,
    dirty: value.dirty === true,
    // Shares are checked the same way as in a payload.
    shares: (shares as unknown[]).filter(isObject).flatMap((s) =>
      /^[\w-]{22}$/.test(String(s.id)) && /^[\w-]{22,64}$/.test(String(s.token)) && /^[\w-]{43}$/.test(String(s.key))
        ? [{ id: String(s.id), token: String(s.token), key: String(s.key), label: String(s.label ?? '').slice(0, 32), created: String(s.created ?? '') }]
        : [],
    ),
    friends,
    removed: readRemoved(value.removed),
    sent: isObject(value.sent) ? Object.fromEntries(Object.entries(value.sent).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {},
    position: readPosition(value.position),
    sharePosition: value.sharePosition !== false,
    ownDevices: value.ownDevices !== false,
    room: readOwnRoom(value.room),
  };
}

export const useSync = create<SyncState>()(
  persist(emptySync, {
    name: SYNC_KEY,
    storage: createJSONStorage(() => localStorage),
    partialize: ({ status: _status, ...rest }) => rest,
    merge: (saved, current) => ({ ...current, ...sanitizeSync(saved) }),
  }),
);
