/**
 * TarkovFieldbook's sync server, a Cloudflare Worker. It keeps the progress that players share
 * between their own devices and with friends, and passes on their chat, and it cannot read either:
 * the app encrypts everything with a key that only the links carry, and the server keeps the
 * encrypted text, a version and when it last changed. See sync/README.md.
 *
 *   GET    /v1/profiles/:id   the encrypted text, its version and when it changed (404: none)
 *   PUT    /v1/profiles/:id   { data, version } with "Authorization: Bearer <token>": stores the text
 *                             if `version` is the stored one (null: whatever it is); 409 with the
 *                             stored one if not, so the app can merge; the first PUT sets the token
 *   DELETE /v1/profiles/:id   with the token: removes it (stops the sharing)
 *
 *   PUT    /v1/rooms/:id      with the token: makes a player's chat room theirs (the app does it
 *                             before any friend gets the room's link); again with the same token: kept
 *   GET    /v1/rooms/:id?since=<n>   a WebSocket to the room: the messages after number `since` at once
 *                             ({ t: "history", msgs }), then each new one ({ t: "msg", msg }). Only the
 *                             owner posts, with the token in the message: { t: "post", token, data, n }
 *   DELETE /v1/rooms/:id      with the token: removes the room and its messages; the devices in it are
 *                             closed with code 4004, and the id is not taken again
 *
 * Each id is a Durable Object, so the writes to one id come one at a time. A record or a room nobody
 * wrote to for 180 days is deleted; a room's messages go after a week, and it keeps the newest 100. A
 * room sleeps while nobody writes (the WebSocket Hibernation API), and pings are answered without
 * waking it.
 */

import { DurableObject } from 'cloudflare:workers';
import { KEEP_DAYS, KEEP_MESSAGES, MAX_DATA, MAX_LISTENERS, MAX_MESSAGE, MAX_POSTS, MESSAGE_DAYS } from './limits.ts';

/** The parts of a Durable Object's storage this uses (the KV calls, in SQLite-backed objects too). */
export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(options: { prefix?: string; start?: string; limit?: number }): Promise<Map<string, T>>;
  deleteAll(): Promise<void>;
  setAlarm(time: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

/** A WebSocket as a room holds it: the runtime's, or the tests' stand-in. */
export interface Socket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
}

/** A Durable Object's state: its storage, and the WebSockets it holds while it sleeps. */
export interface State {
  storage: Storage;
  acceptWebSocket(ws: Socket): void;
  getWebSockets(): Socket[];
  setWebSocketAutoResponse(pair: WebSocketRequestResponsePair): void;
}

interface Namespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface Env {
  PROFILES: Namespace;
  ROOMS: Namespace;
  /** The sites allowed to call it, comma separated: "https://nahoy93.github.io,http://localhost:5173". */
  ORIGINS?: string;
}

/** An id: 16 random bytes in base64url. */
const ID = /^[\w-]{22}$/;
/** A token: 16 to 48 random bytes in base64url. */
const TOKEN = /^[\w-]{22,64}$/;
const DAY = 86_400_000;

interface Stored {
  /** The SHA-256 of the token that wrote it first, in hex. */
  owner: string;
  version: number;
  updatedAt: string;
  data: string;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

const bearer = (request: Request) => /^Bearer ([\w-]+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';

async function sha256(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings of the same length in the same time whatever they hold. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** One shared profile: its encrypted text, and who may write it. */
export class Profile extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const storage = this.ctx.storage;
    const stored = await storage.get<Stored>('profile');
    if (request.method === 'GET')
      return stored ? json({ version: stored.version, updatedAt: stored.updatedAt, data: stored.data }) : json({ error: 'missing' }, 404);

    const owner = await sha256(bearer(request));
    if (stored && !same(stored.owner, owner)) return json({ error: 'token' }, 403);
    if (request.method === 'DELETE') {
      await storage.deleteAll();
      await storage.deleteAlarm();
      return new Response(null, { status: 204 });
    }

    let body: { data?: unknown; version?: unknown };
    try {
      body = await request.json();
    } catch {
      return json({ error: 'json' }, 400);
    }
    const { data, version } = body;
    if (typeof data !== 'string' || !/^[\w-]+$/.test(data)) return json({ error: 'data' }, 400);
    if (data.length > MAX_DATA) return json({ error: 'size' }, 413);
    if (version !== null && (typeof version !== 'number' || !Number.isInteger(version) || version < 0)) return json({ error: 'version' }, 400);
    const current = stored?.version ?? 0;
    if (version !== null && version !== current)
      return json({ error: 'version', version: current, updatedAt: stored?.updatedAt ?? null, data: stored?.data ?? null }, 409);
    const next: Stored = { owner, version: current + 1, updatedAt: new Date().toISOString(), data };
    await storage.put('profile', next);
    await storage.setAlarm(Date.now() + KEEP_DAYS * DAY);
    return json({ version: next.version, updatedAt: next.updatedAt });
  }

  /** Nobody wrote to it for KEEP_DAYS days. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

/** A chat message as a room keeps it: its number in the room, when it came, and the encrypted text. */
export interface Message {
  id: number;
  at: string;
  data: string;
}

interface RoomMeta {
  /** The SHA-256 of the owner's token, in hex. */
  owner: string;
  /** The next message's number. */
  next: number;
  /** When the owner made it theirs or last wrote in it (ISO time). */
  at: string;
}

/** A message's key: its number, padded so the keys sort in order. */
const messageKey = (id: number) => `m:${String(id).padStart(12, '0')}`;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A post from the owner's app, or why it is not one. */
function readPost(raw: string | ArrayBuffer): { token: string; data: string; n?: string } | 'bad' | 'size' {
  if (typeof raw !== 'string') return 'bad';
  if (raw.length > MAX_MESSAGE + 256) return 'size';
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return 'bad';
  }
  if (!isObject(value) || value.t !== 'post') return 'bad';
  const { token, data, n } = value;
  if (typeof token !== 'string' || !TOKEN.test(token)) return 'bad';
  if (typeof data !== 'string' || !/^[\w-]+$/.test(data)) return 'bad';
  if (data.length > MAX_MESSAGE) return 'size';
  if (n !== undefined && (typeof n !== 'string' || !/^[\w-]{1,24}$/.test(n))) return 'bad';
  return { token, data, ...(typeof n === 'string' && { n }) };
}

/** Sends to one socket, which may have gone meanwhile. */
function tell(ws: Socket, value: unknown) {
  try {
    ws.send(JSON.stringify(value));
  } catch {
    // Closed: it hears nothing more.
  }
}

/**
 * One player's chat room: the messages their devices post, encrypted, to every device that listens
 * (theirs and their friends'), and the newest ones for a device that connects later.
 */
export class Room extends DurableObject<Env> {
  /** When the posts of the last minute came, to slow a flood (forgotten while the room sleeps). */
  private posts: number[] = [];

  constructor(ctx: State, env: Env) {
    super(ctx, env);
    // A ping keeps a quiet connection open without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'DELETE') return this.remove(request);
    if (request.method === 'PUT') return this.claim(request);
    if (this.ctx.getWebSockets().length >= MAX_LISTENERS) return json({ error: 'full' }, 429);
    const since = Math.floor(Number(new URL(request.url).searchParams.get('since'))) || 0;
    const pair = new WebSocketPair();
    await this.join(pair[1], since);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /**
   * A device that listens: the messages after number `since` at once, then each new one. In a removed
   * room it is closed with code 4004 at once, so that it does not try again (a WebSocket's app does
   * not see an HTTP error, only that it could not connect).
   */
  async join(ws: Socket, since: number): Promise<void> {
    this.ctx.acceptWebSocket(ws);
    if (await this.ctx.storage.get<boolean>('gone')) return ws.close(4004, 'gone');
    tell(ws, { t: 'history', msgs: await this.history(Math.max(0, since)) });
  }

  /**
   * The owner's app makes the room theirs before any friend gets its link, so that no friend can make
   * it theirs first and write as them.
   */
  private async claim(request: Request): Promise<Response> {
    const storage = this.ctx.storage;
    if (await storage.get<boolean>('gone')) return json({ error: 'gone' }, 410);
    const owner = await sha256(bearer(request));
    const meta = await storage.get<RoomMeta>('meta');
    if (meta && !same(meta.owner, owner)) return json({ error: 'token' }, 403);
    if (!meta) {
      await storage.put('meta', { owner, next: 1, at: new Date().toISOString() } satisfies RoomMeta);
      await storage.setAlarm(Date.now() + KEEP_DAYS * DAY);
    }
    return new Response(null, { status: 204 });
  }

  /** The kept messages after number `since`, of the last MESSAGE_DAYS days. */
  async history(since: number): Promise<Message[]> {
    const kept = await this.ctx.storage.list<Message>({ prefix: 'm:', start: messageKey(since + 1) });
    const from = Date.now() - MESSAGE_DAYS * DAY;
    return [...kept.values()].filter((m) => Date.parse(m.at) >= from);
  }

  /** A post from the owner: kept and sent to every device in the room. Anything else gets an error. */
  async webSocketMessage(ws: Socket, raw: string | ArrayBuffer): Promise<void> {
    const post = readPost(raw);
    if (typeof post === 'string') return tell(ws, { t: 'error', error: post });
    // Worked out before the storage calls below, which then run without anything in between.
    const owner = await sha256(post.token);
    const storage = this.ctx.storage;
    const meta = await storage.get<RoomMeta>('meta');
    // A room nobody made theirs (or a removed one) takes no posts.
    if (!meta || !same(meta.owner, owner)) return tell(ws, { t: 'error', error: 'token', ...(post.n && { n: post.n }) });
    const now = Date.now();
    this.posts = this.posts.filter((at) => now - at < 60_000);
    if (this.posts.length >= MAX_POSTS) return tell(ws, { t: 'error', error: 'rate', ...(post.n && { n: post.n }) });
    this.posts.push(now);
    const msg: Message = { id: meta.next, at: new Date(now).toISOString(), data: post.data };
    await storage.put(messageKey(msg.id), msg);
    await storage.put('meta', { owner, next: msg.id + 1, at: msg.at } satisfies RoomMeta);
    if (msg.id > KEEP_MESSAGES) await storage.delete(messageKey(msg.id - KEEP_MESSAGES));
    // The messages of more than a week ago go (the oldest come first); the alarm takes the rest.
    for (const [key, old] of await storage.list<Message>({ prefix: 'm:', limit: 10 }))
      if (Date.parse(old.at) < now - MESSAGE_DAYS * DAY) await storage.delete(key);
    await storage.setAlarm(now + MESSAGE_DAYS * DAY);
    // The sender's nonce lets its device see that this is the message it sent.
    for (const other of this.ctx.getWebSockets()) tell(other, { t: 'msg', msg, ...(post.n && { n: post.n }) });
  }

  /** Completes the closing handshake. */
  async webSocketClose(ws: Socket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      // Already closed.
    }
  }

  async webSocketError(): Promise<void> {
    // The runtime closes the socket; nothing is kept per socket.
  }

  /** The owner removes the room: its messages go, and the devices in it are told. */
  private async remove(request: Request): Promise<Response> {
    const meta = await this.ctx.storage.get<RoomMeta>('meta');
    if (meta && !same(meta.owner, await sha256(bearer(request)))) return json({ error: 'token' }, 403);
    if (meta) await this.close();
    return new Response(null, { status: 204 });
  }

  /**
   * The messages go, and the devices in the room are closed with code 4004. The id is not taken again
   * for KEEP_DAYS days: a friend who had the link must not make it theirs and write as the player
   * to a device that has not heard of the new room yet.
   */
  private async close() {
    const storage = this.ctx.storage;
    await storage.deleteAll();
    await storage.put('gone', true);
    await storage.setAlarm(Date.now() + KEEP_DAYS * DAY);
    for (const ws of this.ctx.getWebSockets())
      try {
        ws.close(4004, 'gone');
      } catch {
        // Already closed.
      }
  }

  /**
   * A week after the last message: the messages of more than a week ago go. Once nobody wrote in it for
   * KEEP_DAYS days, it is closed; a closed room is forgotten after as long again.
   */
  async alarm(): Promise<void> {
    const storage = this.ctx.storage;
    if (await storage.get<boolean>('gone')) return storage.deleteAll();
    const meta = await storage.get<RoomMeta>('meta');
    const now = Date.now();
    if (!meta || Date.parse(meta.at) + KEEP_DAYS * DAY <= now) return this.close();
    let next = Date.parse(meta.at) + KEEP_DAYS * DAY;
    for (const [key, old] of await storage.list<Message>({ prefix: 'm:' })) {
      const ends = Date.parse(old.at) + MESSAGE_DAYS * DAY;
      if (ends <= now) await storage.delete(key);
      else next = Math.min(next, ends);
    }
    await storage.setAlarm(next);
  }
}

/** The answer's CORS headers for a site that may call the server. */
function cors(request: Request, env: Env): Record<string, string> | null {
  const origin = request.headers.get('origin');
  if (!origin) return {};
  const allowed = (env.ORIGINS ?? '').split(',').map((o) => o.trim());
  if (!allowed.includes(origin)) return null;
  return { 'access-control-allow-origin': origin, vary: 'origin' };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = cors(request, env);
    if (!headers) return json({ error: 'origin' }, 403);
    if (request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          'access-control-allow-methods': 'GET, PUT, DELETE',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-max-age': '86400',
        },
      });
    const path = new URL(request.url).pathname;
    const room = /^\/v1\/rooms\/([^/]+)$/.exec(path)?.[1];
    if (room !== undefined) return toRoom(request, env, room, headers);
    const id = /^\/v1\/profiles\/([^/]+)$/.exec(path)?.[1];
    if (!id || !ID.test(id)) return json({ error: 'not found' }, 404, headers);
    if (!['GET', 'PUT', 'DELETE'].includes(request.method)) return json({ error: 'method' }, 405, headers);
    if (request.method !== 'GET' && !TOKEN.test(bearer(request))) return json({ error: 'token' }, 401, headers);
    if (Number(request.headers.get('content-length') ?? 0) > MAX_DATA + 1024) return json({ error: 'size' }, 413, headers);
    return withHeaders(await env.PROFILES.get(env.PROFILES.idFromName(id)).fetch(request), headers);
  },
};

function withHeaders(answer: Response, headers: Record<string, string>): Response {
  const out = new Response(answer.body, answer);
  for (const [name, value] of Object.entries(headers)) out.headers.set(name, value);
  return out;
}

/**
 * A request for a chat room: a WebSocket to listen (and, for the owner, to post), or the owner's
 * claim or delete. Checked here, so that a request the room would turn away does not wake it.
 */
async function toRoom(request: Request, env: Env, id: string, headers: Record<string, string>): Promise<Response> {
  if (!ID.test(id)) return json({ error: 'not found' }, 404, headers);
  const room = () => env.ROOMS.get(env.ROOMS.idFromName(id));
  if (request.method === 'PUT' || request.method === 'DELETE') {
    if (!TOKEN.test(bearer(request))) return json({ error: 'token' }, 401, headers);
    return withHeaders(await room().fetch(request), headers);
  }
  if (request.method !== 'GET') return json({ error: 'method' }, 405, headers);
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'websocket' }, 426, headers);
  // The WebSocket's answer goes back as the room gave it.
  return room().fetch(request);
}
