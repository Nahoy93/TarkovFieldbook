/**
 * The chat between friends as the app shows it: the messages of the rooms it listens to (see chat.ts,
 * which loads once the app starts syncing), which of them are new, the Morse code playing, and the
 * player's choices. Small, so that the top bar can show the new messages without loading the chat.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** The longest message, in characters. */
export const MAX_TEXT = 500;

export interface ChatMessage {
  /** Whose room it came in: 'me' (the player's, from any of their devices), or a friend's id. */
  from: string;
  room: string;
  /** Its number in the room (0 while it is being sent). */
  id: number;
  /** When the server took it (ISO time); while it is being sent, when it was written. */
  at: string;
  text: string;
  /** Whether the sender lets friends hear it as Morse code. */
  morse: boolean;
  /** The player's message: a random tag, to know it when the server passes it back. */
  n?: string;
  /** The player's message did not get through: too many in a minute, or no connection. */
  failed?: 'rate' | 'error';
}

/** In the order shown: by when the server took them, the player's still on their way last. */
export function inOrder(messages: ChatMessage[]): ChatMessage[] {
  return [...messages].sort((a, b) => Number(!a.id) - Number(!b.id) || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) || a.id - b.id);
}

interface Chat {
  messages: ChatMessage[];
  /** The rooms the app listens to, and how many of them are connected now. */
  rooms: number;
  online: number;
  /** What the player is writing: in the chat's box, or keyed in Morse code with the chat closed. */
  draft: string;
  /** The dots and dashes of the letter being keyed (morseKey.ts). */
  keying: string;
  /** The browser add-on's version, once it says it is there (extension/). */
  addon: string | null;
}

export const useChat = create<Chat>(() => ({ messages: [], rooms: 0, online: 0, draft: '', keying: '', addon: null }));

/** A key the player chose: the key's place on the keyboard (`KeyboardEvent.code`) and its name to show. */
export interface BoundKey {
  code: string;
  label: string;
}

/** The speeds to key at, in words a minute. */
export const SPEEDS = [8, 12, 16] as const;

export interface ChatPrefs {
  /** Friends' new messages play here as Morse code (unless the sender turned that off). */
  morseIn: boolean;
  /** … in raid mode on the map too. */
  morseRaid: boolean;
  /** Friends hear this player's messages as Morse code. */
  morseOut: boolean;
  /** The newest message read in each room: the friends' messages after it are new. */
  seen: Record<string, number>;
  /** The key to write in Morse code with (a short press is a dot, a long one a dash), and the one that sends. */
  morseKey: BoundKey | null;
  sendKey: BoundKey | null;
  /** How fast the player keys, in words a minute: it sets how long a dash and the pauses are. */
  wpm: number;
  /** The Windows app: the keys work in the game too (desktop/keys.ts). */
  gameKeys: boolean;
}

export const CHAT_KEY = 'tarkovfieldbook.chat';

const defaults = (): ChatPrefs => ({ morseIn: true, morseRaid: true, morseOut: true, seen: {}, morseKey: null, sendKey: null, wpm: 12, gameKeys: true });

const boundKey = (value: unknown): BoundKey | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { code, label } = value as Record<string, unknown>;
  return typeof code === 'string' && /^\w{1,32}$/.test(code) && typeof label === 'string' && label.length > 0 && label.length <= 32 ? { code, label } : null;
};

/** Saved choices with only valid values. */
export function sanitizeChatPrefs(value: unknown): ChatPrefs {
  const d = defaults();
  if (typeof value !== 'object' || value === null) return d;
  const v = value as Record<string, unknown>;
  const seen = typeof v.seen === 'object' && v.seen !== null ? Object.entries(v.seen) : [];
  return {
    morseIn: v.morseIn !== false,
    morseRaid: v.morseRaid !== false,
    morseOut: v.morseOut !== false,
    seen: Object.fromEntries(seen.filter((e): e is [string, number] => /^[\w-]{22}$/.test(e[0]) && Number.isInteger(e[1]) && e[1] > 0).slice(-50)),
    morseKey: boundKey(v.morseKey),
    sendKey: boundKey(v.sendKey),
    wpm: SPEEDS.includes(v.wpm as (typeof SPEEDS)[number]) ? (v.wpm as number) : d.wpm,
    gameKeys: v.gameKeys !== false,
  };
}

export const useChatPrefs = create<ChatPrefs>()(
  persist(defaults, {
    name: CHAT_KEY,
    storage: createJSONStorage(() => localStorage),
    merge: (saved, current) => ({ ...current, ...sanitizeChatPrefs(saved) }),
  }),
);

/** The friends' messages not read yet. */
export const unread = (messages: ChatMessage[], seen: Record<string, number>) => messages.filter((m) => m.from !== 'me' && m.id > (seen[m.room] ?? 0)).length;

/** Every message as read, up to the newest in each room. */
export function markRead() {
  const newest: Record<string, number> = {};
  for (const m of useChat.getState().messages) if (m.id > (newest[m.room] ?? 0)) newest[m.room] = m.id;
  const { seen } = useChatPrefs.getState();
  if (Object.entries(newest).every(([room, id]) => (seen[room] ?? 0) >= id)) return;
  // The rooms still listened to, and the newest others (a room is left when a friend makes a new one).
  useChatPrefs.setState({ seen: Object.fromEntries([...Object.entries(seen).filter(([room]) => !(room in newest)), ...Object.entries(newest)].slice(-50)) });
}

/** The Morse code playing now (morse.ts), for the bar that can stop it. */
export const useMorse = create<{ playing: { text: string; from: string; code: string } | null; stop: () => void }>(() => ({ playing: null, stop: () => undefined }));
