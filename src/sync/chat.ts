/**
 * The chat between friends. A player who shares has a chat room at the sync server (sync/worker.ts):
 * their devices write in it, and the friends they share with listen there (the room's link comes in
 * the share), as do their own devices. The app keeps a WebSocket open to each room it listens to: the
 * player's own and each friend's. A message is encrypted with the room's key, like the shares, so the
 * server cannot read it. A friend's new message plays as Morse code where both let it (app/morse.ts),
 * and is told about when the chat is not open.
 */
import { playMorse } from '../app/morse.ts';
import { notify } from '../app/timers.ts';
import { toast, useUI } from '../app/ui.tsx';
import { inShell } from '../desktop/bridge.ts';
import i18n from '../i18n/index.ts';
import { roomSocket, syncServer } from './api.ts';
import { inOrder, markRead, MAX_TEXT, useChat, useChatPrefs, type ChatMessage } from './chatState.ts';
import { randomText, seal, unseal } from './crypto.ts';
import { refreshFriends, replaceRoom, syncNow } from './engine.ts';
import { useSync } from './state.ts';

/** How long a message may take to reach the server before it counts as not sent. */
export const SEND_WAIT = 10_000;
/** How long to wait before connecting again after each failed try in a row, in seconds. */
export const RETRY = [1, 2, 5, 10, 30, 60, 300];
/** A quiet connection says something this often, so that nothing on the way closes it. */
export const PING_EVERY = 30_000;
/** How many messages the app keeps (a room keeps its newest 100 of the last week). */
const KEEP = 400;

/** What a message holds, encrypted: the text, the sender's tag for it, and whether friends may hear it as Morse code. */
interface ChatPayload {
  v: 1;
  text: string;
  n: string;
  morse?: false;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A message's content with only valid values, or null. */
export function readChatPayload(value: unknown): { text: string; morse: boolean; n?: string } | null {
  if (!isObject(value) || value.v !== 1 || typeof value.text !== 'string') return null;
  const text = value.text.slice(0, MAX_TEXT).trim();
  if (!text) return null;
  return { text, morse: value.morse !== false, ...(typeof value.n === 'string' && /^[\w-]{1,24}$/.test(value.n) && { n: value.n }) };
}

/** A room the app listens to, and its connection. */
interface Room {
  id: string;
  key: string;
  /** Whose: 'me', or the friend's id. */
  from: string;
  ws: WebSocket | null;
  /** Connected, and the messages it missed are in. */
  ready: boolean;
  /** The newest message number heard: a new connection asks only for the ones after it. */
  since: number;
  /** The pings sent since it last heard anything (a ping's answer too). */
  unanswered: number;
  tries: number;
  retry: ReturnType<typeof setTimeout> | null;
  ping: ReturnType<typeof setInterval> | null;
  /** What it was sent, read in order (opening a message takes a moment). */
  reading: Promise<void>;
}

const rooms = new Map<string, Room>();
/** Rooms the server removed: not tried again (a friend's new one comes with their share). */
const removed = new Set<string>();
/** The player's messages on their way: when each counts as not sent. */
const waiting = new Map<string, ReturnType<typeof setTimeout>>();

const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
const friendName = (id: string) => useSync.getState().friends.find((f) => f.id === id)?.name || i18n.t('sync.friendNoName');

/** The rooms to listen to now: the player's own, and each friend's that still shares. */
function wanted(): Map<string, { key: string; from: string }> {
  const s = useSync.getState();
  const out = new Map<string, { key: string; from: string }>();
  if (s.room && !removed.has(s.room.id)) out.set(s.room.id, { key: s.room.key, from: 'me' });
  for (const f of s.friends) {
    const room = f.data?.room;
    if (room && !f.gone && !removed.has(room.id) && !out.has(room.id)) out.set(room.id, { key: room.key, from: f.id });
  }
  return out;
}

function counts() {
  useChat.setState({ rooms: rooms.size, online: [...rooms.values()].filter((r) => r.ready).length });
}

/** Listens to the rooms wanted now, and leaves the others. */
function update() {
  const want = wanted();
  for (const room of [...rooms.values()]) {
    const w = want.get(room.id);
    if (!w || w.key !== room.key || w.from !== room.from) leave(room);
  }
  for (const [id, w] of want)
    if (!rooms.has(id)) connect({ id, ...w, ws: null, ready: false, since: 0, unanswered: 0, tries: 0, retry: null, ping: null, reading: Promise.resolve() });
  counts();
  // The messages of a friend the player removed go with them.
  const friends = new Set(useSync.getState().friends.map((f) => f.id));
  const { messages } = useChat.getState();
  if (messages.some((m) => m.from !== 'me' && !friends.has(m.from))) useChat.setState({ messages: messages.filter((m) => m.from === 'me' || friends.has(m.from)) });
}

function connect(room: Room) {
  rooms.set(room.id, room);
  let ws: WebSocket;
  try {
    ws = new WebSocket(roomSocket(room.id, room.since));
  } catch {
    later(room);
    return;
  }
  room.ws = ws;
  room.unanswered = 0;
  ws.onopen = () => {
    room.ping = setInterval(() => {
      // No answer to three pings: the connection died without saying so (a computer that slept).
      if (room.unanswered >= 3) return again(room);
      room.unanswered += 1;
      if (ws.readyState === WebSocket.OPEN) ws.send('ping');
    }, PING_EVERY);
  };
  ws.onmessage = (event: MessageEvent) => {
    room.unanswered = 0;
    room.reading = room.reading.then(() => heard(room, event.data)).catch(() => undefined);
  };
  ws.onclose = (event: CloseEvent) => {
    closed(room);
    if (event.code === 4004) gone(room);
    else later(room);
  };
}

/** The connection is over: its timers stop, and it no longer counts. */
function closed(room: Room) {
  if (room.ping) clearInterval(room.ping);
  room.ping = null;
  const ws = room.ws;
  room.ws = null;
  room.ready = false;
  if (ws) {
    ws.onopen = ws.onmessage = ws.onclose = null;
    try {
      ws.close(1000);
    } catch {
      // Closed already.
    }
  }
  counts();
}

/** Tries again in a while: longer after each try in a row that failed. */
function later(room: Room) {
  if (room.retry || rooms.get(room.id) !== room) return;
  const wait = RETRY[Math.min(room.tries, RETRY.length - 1)] * 1000 * (0.75 + Math.random() / 2);
  room.tries += 1;
  room.retry = setTimeout(() => {
    room.retry = null;
    if (rooms.get(room.id) === room && !room.ws) connect(room);
  }, wait);
}

/** Connects again at once (a dead connection, or the app back in view). */
function again(room: Room) {
  closed(room);
  if (room.retry) clearTimeout(room.retry);
  room.retry = null;
  room.tries = 0;
  connect(room);
}

function leave(room: Room) {
  rooms.delete(room.id);
  if (room.retry) clearTimeout(room.retry);
  room.retry = null;
  closed(room);
}

/**
 * The server removed the room. A friend's new one comes with their share in a moment; the player's
 * own is made again, unless another of their devices did that already.
 */
function gone(room: Room) {
  removed.add(room.id);
  leave(room);
  if (room.from === 'me') void renew(room.id);
  else setTimeout(() => void refreshFriends(true), 5000);
}

let renewing: Promise<void> | null = null;

function renew(id: string): Promise<void> {
  renewing ??= (async () => {
    await syncNow();
    const s = useSync.getState();
    if (s.room?.id === id && s.status !== 'gone') await replaceRoom();
  })().finally(() => {
    renewing = null;
  });
  return renewing;
}

/** What the server sent in a room. */
async function heard(room: Room, raw: unknown) {
  if (typeof raw !== 'string' || raw === 'pong') return;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return;
  }
  if (!isObject(value)) return;
  if (value.t === 'history' && Array.isArray(value.msgs)) {
    take(room, await open(room, value.msgs), false);
    room.ready = true;
    room.tries = 0;
    counts();
    // The player's messages that waited for the connection go now.
    if (room.from === 'me') for (const m of useChat.getState().messages) if (!m.id && m.n && !m.failed) void transmit(m.n);
  } else if (value.t === 'msg') take(room, await open(room, [value.msg]), true);
  else if (value.t === 'error' && typeof value.n === 'string') {
    fail(value.n, value.error === 'rate' ? 'rate' : 'error');
    // The server does not know the room as the player's: made again.
    if (value.error === 'token' && room.from === 'me') void renew(room.id);
  }
}

/** The messages from the server that open with the room's key. */
async function open(room: Room, list: unknown[]): Promise<ChatMessage[]> {
  const read = await Promise.all(
    list.map(async (m): Promise<ChatMessage | null> => {
      if (!isObject(m) || !Number.isInteger(m.id) || Number(m.id) < 1 || typeof m.at !== 'string' || typeof m.data !== 'string') return null;
      try {
        const payload = readChatPayload(await unseal(room.key, m.data));
        if (!payload) return null;
        const { n, ...rest } = payload;
        return { from: room.from, room: room.id, id: Number(m.id), at: m.at.slice(0, 40), ...rest, ...(room.from === 'me' && n && { n }) };
      } catch {
        return null;
      }
    }),
  );
  return read.filter((m) => m !== null);
}

/** Messages heard in a room: added (the player's own in place of the one on its way); a friend's new one is told about. */
function take(room: Room, msgs: ChatMessage[], live: boolean) {
  if (!msgs.length) return;
  room.since = Math.max(room.since, ...msgs.map((m) => m.id));
  const tags = new Set(msgs.flatMap((m) => (m.n ? [m.n] : [])));
  for (const n of tags) {
    clearTimeout(waiting.get(n));
    waiting.delete(n);
  }
  useChat.setState((x) => {
    const known = new Set(x.messages.map((m) => `${m.room}:${m.id}`));
    const fresh = msgs.filter((m) => !known.has(`${m.room}:${m.id}`));
    const kept = x.messages.filter((m) => m.id || !m.n || !tags.has(m.n));
    return { messages: inOrder([...kept, ...fresh]).slice(-KEEP) };
  });
  if (live && room.from !== 'me') for (const m of msgs) arrived(m);
  if (useUI.getState().chat && visible()) markRead();
}

const short = (text: string) => (text.length > 90 ? `${text.slice(0, 88)}…` : text);

/** A friend's new message: heard as Morse code where the player and the friend let it, and told about when the chat is not open. */
function arrived(m: ChatMessage) {
  const name = friendName(m.from);
  const prefs = useChatPrefs.getState();
  const ui = useUI.getState();
  if (m.morse && prefs.morseIn && (prefs.morseRaid || !ui.raiding)) void playMorse(m.text, name);
  if (ui.chat && visible()) return;
  if (visible()) toast({ title: name, sub: short(m.text), icon: 'chat', action: { label: i18n.t('chat.open'), run: () => useUI.getState().set({ chat: true }) } });
  // The Windows app's window counts as showing also behind the game, where nobody sees its message.
  if (!visible() || (inShell() && !document.hasFocus())) void notify(i18n.t('chat.from', { name }), `chat:${m.room}`, short(m.text));
}

/* ---------- What the player writes ---------- */

/** Writes a message to the friends the player shares with (and their other devices). False without a room to write in. */
export function send(text: string): boolean {
  const body = text.slice(0, MAX_TEXT).trim();
  const room = useSync.getState().room;
  if (!body || !room) return false;
  const n = randomText(12);
  const msg: ChatMessage = { from: 'me', room: room.id, id: 0, at: new Date().toISOString(), text: body, morse: useChatPrefs.getState().morseOut, n };
  useChat.setState((x) => ({ messages: [...x.messages, msg] }));
  start(n);
  return true;
}

/** Sends a message that did not get through again. */
export function resend(n: string) {
  useChat.setState((x) => ({ messages: x.messages.map((m) => (!m.id && m.n === n ? { ...m, failed: undefined, at: new Date().toISOString() } : m)) }));
  start(n);
}

/** Takes away a message that did not get through. */
export function discard(n: string) {
  clearTimeout(waiting.get(n));
  waiting.delete(n);
  useChat.setState((x) => ({ messages: x.messages.filter((m) => m.id || m.n !== n) }));
}

function start(n: string) {
  clearTimeout(waiting.get(n));
  waiting.set(
    n,
    setTimeout(() => fail(n, 'error'), SEND_WAIT),
  );
  void transmit(n);
}

function fail(n: string, why: 'rate' | 'error') {
  clearTimeout(waiting.get(n));
  waiting.delete(n);
  useChat.setState((x) => ({ messages: x.messages.map((m) => (!m.id && m.n === n ? { ...m, failed: why } : m)) }));
}

/** Sends a message on its way when the player's room is connected (else once it is). */
async function transmit(n: string) {
  const own = useSync.getState().room;
  const room = own && rooms.get(own.id);
  const msg = useChat.getState().messages.find((m) => !m.id && m.n === n && !m.failed);
  if (!own || !room?.ready || !room.ws || !msg) return;
  const ws = room.ws;
  const payload: ChatPayload = { v: 1, text: msg.text, n, ...(!msg.morse && { morse: false as const }) };
  const data = await seal(own.key, payload);
  try {
    ws.send(JSON.stringify({ t: 'post', token: own.token, data, n }));
  } catch {
    // Closed meanwhile: the wait runs out, and the player can send it again.
  }
}

/* ---------- For the app's life ---------- */

let stop: (() => void) | null = null;

/** Starts listening to the rooms, for the app's life: called once at the start, after the sync. */
export function startChat() {
  if (stop || !syncServer() || typeof WebSocket === 'undefined') return;
  const quit = useSync.subscribe((s, before) => {
    if (s.room !== before.room || s.friends !== before.friends) update();
  });
  // Back in view or online: a room that waits to try again tries now (a phone closes them in the background).
  const now = () => {
    if (!visible()) return;
    for (const room of rooms.values()) if (!room.ws) again(room);
  };
  document.addEventListener('visibilitychange', now);
  addEventListener('online', now);
  stop = () => {
    quit();
    document.removeEventListener('visibilitychange', now);
    removeEventListener('online', now);
  };
  update();
}

/** For the tests: the chat as if the app had just started. */
export function resetChat() {
  stop?.();
  stop = null;
  for (const room of [...rooms.values()]) leave(room);
  removed.clear();
  for (const timer of waiting.values()) clearTimeout(timer);
  waiting.clear();
  useChat.setState({ messages: [], rooms: 0, online: 0 });
}
