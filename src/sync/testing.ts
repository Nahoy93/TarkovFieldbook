/** For the tests: the sync server in memory, with the real one's rules (sync/worker.ts). */
import { vi } from 'vitest';
import type { GameMode } from '../data/types.ts';
import { emptyProfile, MODES, type Profile } from '../state/profile.ts';
import { newKey, randomText, seal } from './crypto.ts';
import { forFriends, type FriendPayload, type RoomLink } from './merge.ts';

/** A chat room: the token that made it the owner's ('' until then), its messages, and the WebSockets in it. */
interface FakeRoom {
  token: string;
  msgs: { id: number; at: string; data: string }[];
  sockets: Set<FakeSocket>;
}

/** The app's side of a WebSocket to the fake server (the browser's is put aside in the tests). */
export interface FakeSocket {
  url: string;
  readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  /** What the app sent, and what the server sent it. */
  sent: string[];
  received: string[];
  send(data: string): void;
  close(code?: number): void;
}

export function fakeServer(base: string) {
  const records = new Map<string, { token: string; version: number; updatedAt: string; data: string }>();
  const writes: string[] = [];
  const rooms = new Map<string, FakeRoom | 'gone'>();
  /** While true, the rooms cannot be reached; and while `rate`, each post is one too many. */
  const state = { down: false, rate: false };
  const reply = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
  const room = (id: string) => {
    const known = rooms.get(id);
    if (known) return known;
    const made: FakeRoom = { token: '', msgs: [], sockets: new Set() };
    rooms.set(id, made);
    return made;
  };

  /* The rooms' WebSockets, with the server's answers a moment later, like a network. */
  const tell = (ws: FakeSocket, value: unknown) =>
    queueMicrotask(() => {
      if (ws.readyState !== 1) return;
      const data = typeof value === 'string' ? value : JSON.stringify(value);
      ws.received.push(data);
      ws.onmessage?.({ data } as MessageEvent);
    });
  const shut = (ws: FakeSocket, code: number) => {
    if (ws.readyState === 3) return;
    ws.readyState = 3;
    for (const r of rooms.values()) if (r !== 'gone') r.sockets.delete(ws);
    queueMicrotask(() => ws.onclose?.({ code, reason: '' } as CloseEvent));
  };
  /** Posts a message in a room, as its owner's app would: kept, and passed to every device in it. */
  const post = (r: FakeRoom, data: string, n?: string) => {
    const msg = { id: (r.msgs.at(-1)?.id ?? 0) + 1, at: new Date().toISOString(), data };
    r.msgs.push(msg);
    for (const other of r.sockets) tell(other, { t: 'msg', msg, ...(n && { n }) });
  };
  class Socket implements FakeSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readyState = 0;
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    sent: string[] = [];
    received: string[] = [];
    url: string;
    constructor(url: string) {
      this.url = url;
      const [, id = '', since = '0'] = /\/v1\/rooms\/([\w-]+)\?since=(\d+)$/.exec(url) ?? [];
      sockets.push(this);
      queueMicrotask(() => {
        if (state.down) return shut(this, 1006);
        const r = room(id);
        this.readyState = 1;
        this.onopen?.({} as Event);
        if (r === 'gone') return shut(this, 4004);
        r.sockets.add(this);
        tell(this, { t: 'history', msgs: r.msgs.filter((m) => m.id > Number(since)) });
      });
    }
    send(data: string) {
      if (this.readyState !== 1) throw new Error('not open');
      this.sent.push(data);
      const r = [...rooms.values()].find((x): x is FakeRoom => x !== 'gone' && x.sockets.has(this));
      if (!r) return;
      if (data === 'ping') return tell(this, 'pong');
      const value = JSON.parse(data) as { t: string; token: string; data: string; n?: string };
      const answer = (error: string) => tell(this, { t: 'error', error, ...(value.n && { n: value.n }) });
      if (!r.token || r.token !== value.token) return answer('token');
      if (state.rate) return answer('rate');
      post(r, value.data, value.n);
    }
    close(code = 1000) {
      shut(this, code);
    }
  }
  const sockets: FakeSocket[] = [];

  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const token = String((init.headers as Record<string, string> | undefined)?.authorization ?? '').replace('Bearer ', '');
    const method = init.method ?? 'GET';
    if (url.startsWith(`${base}/v1/rooms/`)) {
      if (state.down) throw new TypeError('Failed to fetch');
      const id = url.slice(`${base}/v1/rooms/`.length);
      const r = rooms.get(id);
      if (r === 'gone') return method === 'DELETE' ? reply(null, 204) : reply({ error: 'gone' }, 410);
      if (r?.token && r.token !== token) return reply({ error: 'token' }, 403);
      if (method === 'PUT') claim(id, token);
      else if (method === 'DELETE') {
        if (r) remove(id);
      } else return reply({ error: 'method' }, 405);
      return reply(null, 204);
    }
    const id = url.slice(`${base}/v1/profiles/`.length);
    const stored = records.get(id);
    if (method === 'GET') return stored ? reply({ version: stored.version, updatedAt: stored.updatedAt, data: stored.data }) : reply({ error: 'missing' }, 404);
    if (stored && stored.token !== token) return reply({ error: 'token' }, 403);
    if (method === 'DELETE') {
      records.delete(id);
      return reply(null, 204);
    }
    const { data, version } = JSON.parse(String(init.body)) as { data: string; version: number | null };
    const current = stored?.version ?? 0;
    if (version !== null && version !== current) return reply({ error: 'version', version: current, updatedAt: stored?.updatedAt ?? null, data: stored?.data ?? null }, 409);
    writes.push(id);
    const updatedAt = new Date().toISOString();
    records.set(id, { token, version: current + 1, updatedAt, data });
    return reply({ version: current + 1, updatedAt });
  });

  /** A friend's share on the server, as their devices would write it: their PvP progress, the rest empty. */
  async function share(name: string, pvp: Partial<Profile>, mode: GameMode = 'pvp', room?: RoomLink) {
    const id = randomText();
    const key = newKey();
    const profiles = Object.fromEntries(MODES.map((m) => [m, forFriends({ ...emptyProfile(), ...(m === mode ? pvp : {}) })]));
    const payload: FriendPayload = { v: 1, name, updatedAt: new Date().toISOString(), profiles: profiles as FriendPayload['profiles'], ...(room && { room }) };
    records.set(id, { token: randomText(24), version: 1, updatedAt: payload.updatedAt, data: await seal(key, payload) });
    return { id, key };
  }

  /** Removes a room: the devices in it are closed with code 4004. */
  function remove(id: string) {
    const r = rooms.get(id);
    rooms.set(id, 'gone');
    if (r && r !== 'gone') for (const ws of r.sockets) shut(ws, 4004);
  }

  /** A room made a friend's, as their app does before it gives the link out. */
  function claim(id: string, token: string) {
    room(id);
    (rooms.get(id) as FakeRoom).token = token;
  }

  /** A friend writes in their room (`payload` as their app encrypts it). */
  async function say(link: RoomLink, payload: unknown) {
    const r = rooms.get(link.id);
    if (!r || r === 'gone') throw new Error('no room');
    post(r, await seal(link.key, payload));
  }

  /** The connections to a room are lost (no close from the server), and new ones fail while `down`. */
  function drop(id: string) {
    const r = rooms.get(id);
    if (r && r !== 'gone') for (const ws of r.sockets) shut(ws, 1006);
  }

  /** The WebSockets connected to a room now. */
  const listening = (id: string) => {
    const r = rooms.get(id);
    return r && r !== 'gone' ? [...r.sockets] : [];
  };

  return { records, writes, rooms, fetch, share, WebSocket: Socket, sockets, state, remove, claim, say, drop, listening };
}
