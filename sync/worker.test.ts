import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEEP_DAYS, KEEP_MESSAGES, MAX_DATA, MAX_LISTENERS, MAX_MESSAGE, MAX_POSTS, MESSAGE_DAYS } from './limits.ts';
import worker, { Profile, Room, type Env, type Socket, type State, type Storage } from './worker.ts';

/** A Durable Object's storage in memory. */
class Memory implements Storage {
  values = new Map<string, unknown>();
  alarm: number | null = null;
  async get<T>(key: string) {
    return structuredClone(this.values.get(key)) as T | undefined;
  }
  async put(key: string, value: unknown) {
    this.values.set(key, structuredClone(value));
  }
  async delete(key: string) {
    return this.values.delete(key);
  }
  async list<T>({ prefix = '', start = '', limit = Infinity }: { prefix?: string; start?: string; limit?: number }) {
    const keys = [...this.values.keys()].filter((k) => k.startsWith(prefix) && k >= start).sort().slice(0, limit);
    return new Map(keys.map((k) => [k, structuredClone(this.values.get(k)) as T]));
  }
  async deleteAll() {
    this.values.clear();
  }
  async setAlarm(time: number) {
    this.alarm = time;
  }
  async deleteAlarm() {
    this.alarm = null;
  }
}

/** A WebSocket in a room: what it was sent, and whether it was closed. */
class Device implements Socket {
  got: Record<string, unknown>[] = [];
  closed: { code?: number; reason?: string } | null = null;
  send(message: string) {
    if (this.closed) throw new Error('closed');
    this.got.push(JSON.parse(message));
  }
  close(code?: number, reason?: string) {
    this.closed = { code, reason };
  }
  /** The last thing it was sent. */
  get last() {
    return this.got.at(-1);
  }
}

/** A Durable Object's state in memory: its storage and the sockets it holds. */
function state(storage = new Memory()): State & { storage: Memory; sockets: Socket[] } {
  const sockets: Socket[] = [];
  return {
    storage,
    sockets,
    acceptWebSocket: (ws) => void sockets.push(ws),
    getWebSockets: () => sockets.filter((ws) => !(ws as Device).closed),
    setWebSocketAutoResponse: () => undefined,
  };
}

/** The server with its objects in memory, and a way to call it. */
function server(origins = 'https://nahoy93.github.io') {
  const objects = new Map<string, Profile>();
  const storages = new Map<string, Memory>();
  const rooms: Request[] = [];
  const env: Env = {
    ORIGINS: origins,
    PROFILES: {
      idFromName: (name) => name,
      get: (id) => {
        const key = String(id);
        if (!objects.has(key)) {
          const storage = new Memory();
          storages.set(key, storage);
          objects.set(key, new Profile(state(storage), env));
        }
        return objects.get(key)!;
      },
    },
    // The rooms answer for themselves (see the room's own tests): here, what reaches them.
    ROOMS: {
      idFromName: (name) => name,
      get: () => ({
        fetch: async (request: Request) => {
          rooms.push(request);
          return request.method === 'GET' ? new Response('the room') : new Response(null, { status: 204 });
        },
      }),
    },
  };
  const call = (method: string, path: string, options: { token?: string; body?: unknown; origin?: string | null; upgrade?: string } = {}) => {
    const headers: Record<string, string> = {};
    if (options.origin !== null) headers.origin = options.origin ?? 'https://nahoy93.github.io';
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.upgrade) headers.upgrade = options.upgrade;
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    return worker.fetch(new Request(`https://sync.example${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) }), env);
  };
  return { call, objects, storages, rooms, env };
}

const ID = 'AAAAAAAAAAAAAAAAAAAAAA';
const TOKEN = 'secret-secret-secret-secret';
const path = `/v1/profiles/${ID}`;

describe('sync server', () => {
  it('keeps the first writer’s text, with a version that counts up', async () => {
    const { call, storages } = server();
    expect((await call('GET', path)).status).toBe(404);

    const first = await call('PUT', path, { token: TOKEN, body: { data: 'abc', version: 0 } });
    expect(first.status).toBe(200);
    expect(first.headers.get('access-control-allow-origin')).toBe('https://nahoy93.github.io');
    expect(await first.json()).toMatchObject({ version: 1 });

    const read = await call('GET', path);
    expect(await read.json()).toMatchObject({ version: 1, data: 'abc' });
    expect(read.headers.get('cache-control')).toBe('no-store');

    expect(await (await call('PUT', path, { token: TOKEN, body: { data: 'abd', version: 1 } })).json()).toMatchObject({ version: 2 });
    // The token is kept as a hash only.
    expect(JSON.stringify([...storages.get(ID)!.values])).not.toContain(TOKEN);
    // Deleted when nobody writes to it for half a year.
    expect(storages.get(ID)!.alarm).toBeGreaterThan(Date.now() + (KEEP_DAYS - 1) * 86_400_000);
  });

  it('answers a write on an older version with what is stored, so the app can merge', async () => {
    const { call } = server();
    await call('PUT', path, { token: TOKEN, body: { data: 'one', version: 0 } });
    await call('PUT', path, { token: TOKEN, body: { data: 'two', version: 1 } });
    const late = await call('PUT', path, { token: TOKEN, body: { data: 'old', version: 1 } });
    expect(late.status).toBe(409);
    expect(await late.json()).toMatchObject({ error: 'version', version: 2, data: 'two' });
    // A share for a friend is written whatever the version is.
    expect(await (await call('PUT', path, { token: TOKEN, body: { data: 'any', version: null } })).json()).toMatchObject({ version: 3 });
  });

  it('lets only the token that made it write or delete it', async () => {
    const { call } = server();
    await call('PUT', path, { token: TOKEN, body: { data: 'mine', version: 0 } });
    expect((await call('PUT', path, { token: 'another-token-another-token', body: { data: 'theirs', version: null } })).status).toBe(403);
    expect((await call('DELETE', path, { token: 'another-token-another-token' })).status).toBe(403);
    expect((await call('PUT', path, { body: { data: 'none', version: null } })).status).toBe(401);
    expect((await call('DELETE', path, { token: TOKEN })).status).toBe(204);
    expect((await call('GET', path)).status).toBe(404);
  });

  it('turns away what is not a record, too big, or from another site', async () => {
    const { call } = server();
    expect((await call('GET', '/v1/profiles/short')).status).toBe(404);
    expect((await call('GET', '/')).status).toBe(404);
    expect((await call('POST', path, { token: TOKEN })).status).toBe(405);
    expect((await call('PUT', path, { token: TOKEN, body: { data: 'not base64!', version: 0 } })).status).toBe(400);
    expect((await call('PUT', path, { token: TOKEN, body: { data: 'a'.repeat(MAX_DATA + 1), version: 0 } })).status).toBe(413);
    expect((await call('PUT', path, { token: TOKEN, body: { data: 'abc', version: 'x' } })).status).toBe(400);
    expect((await call('GET', path, { origin: 'https://elsewhere.example' })).status).toBe(403);
    // A tool without a browser sends no origin.
    expect((await call('GET', path, { origin: null })).status).toBe(404);
  });

  it('answers the browser’s question before a write', async () => {
    const { call } = server('https://nahoy93.github.io, http://localhost:5173');
    const answer = await call('OPTIONS', path, { origin: 'http://localhost:5173' });
    expect(answer.status).toBe(204);
    expect(answer.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(answer.headers.get('access-control-allow-methods')).toBe('GET, PUT, DELETE');
    expect(answer.headers.get('access-control-allow-headers')).toBe('authorization, content-type');
  });

  it('forgets a record nobody wrote to, and a new first writer can take the id', async () => {
    const { call, objects } = server();
    await call('PUT', path, { token: TOKEN, body: { data: 'abc', version: 0 } });
    await objects.get(ID)!.alarm();
    expect((await call('GET', path)).status).toBe(404);
    expect((await call('PUT', path, { token: 'a-new-token-a-new-token', body: { data: 'new', version: 0 } })).status).toBe(200);
  });
});

describe('chat rooms', () => {
  const post = (data: string, n?: string, token = TOKEN) => JSON.stringify({ t: 'post', token, data, ...(n && { n }) });
  const ask = (room: Room, method: string, token = TOKEN) =>
    room.fetch(new Request(`https://sync.example/v1/rooms/${ID}`, { method, headers: { authorization: `Bearer ${token}` } }));
  /** A room its owner made theirs. */
  async function owned(ctx = state()) {
    const room = new Room(ctx, server().env);
    expect((await ask(room, 'PUT')).status).toBe(204);
    return room;
  }
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the owner’s messages and passes each to every device in the room, the newest for one that comes later', async () => {
    const ctx = state();
    const room = await owned(ctx);
    const pc = new Device();
    const friend = new Device();
    await room.join(pc, 0);
    await room.join(friend, 0);
    expect(friend.last).toEqual({ t: 'history', msgs: [] });

    await room.webSocketMessage(pc, post('abc', 'n1'));
    const sent = { t: 'msg', msg: { id: 1, at: expect.any(String), data: 'abc' }, n: 'n1' };
    expect(pc.last).toEqual(sent);
    expect(friend.last).toEqual(sent);
    await room.webSocketMessage(pc, post('def'));
    expect(friend.last).toMatchObject({ t: 'msg', msg: { id: 2, data: 'def' } });

    // The token is kept as a hash only; the messages go after a week.
    expect(JSON.stringify([...ctx.storage.values])).not.toContain(TOKEN);
    expect(ctx.storage.alarm).toBeGreaterThan(Date.now() + (MESSAGE_DAYS - 1) * 86_400_000);

    // A phone that comes later gets them all; a device back after the first, the one it missed.
    const phone = new Device();
    await room.join(phone, 0);
    expect(phone.last).toMatchObject({ t: 'history', msgs: [{ id: 1, data: 'abc' }, { id: 2, data: 'def' }] });
    const back = new Device();
    await room.join(back, 1);
    expect(back.last).toMatchObject({ t: 'history', msgs: [{ id: 2 }] });

    // A closed connection is left out.
    friend.close(1000);
    await room.webSocketMessage(pc, post('ghi'));
    expect(friend.got).toHaveLength(3);
    expect(phone.last).toMatchObject({ msg: { id: 3 } });
  });

  it('lets only the token that made it theirs post, and turns away what is not a post', async () => {
    const ctx = state();
    const room = new Room(ctx, server().env);
    const owner = new Device();
    const friend = new Device();
    await room.join(owner, 0);
    await room.join(friend, 0);
    // Nobody posts before the owner made it theirs: a friend with the link cannot take it first.
    await room.webSocketMessage(friend, post('first', 'n1', 'another-token-another-token'));
    expect(friend.last).toEqual({ t: 'error', error: 'token', n: 'n1' });
    expect((await ask(room, 'PUT')).status).toBe(204);
    expect((await ask(room, 'PUT')).status).toBe(204);
    expect((await ask(room, 'PUT', 'another-token-another-token')).status).toBe(403);
    await room.webSocketMessage(owner, post('mine'));

    await room.webSocketMessage(friend, post('theirs', 'n2', 'another-token-another-token'));
    expect(friend.last).toEqual({ t: 'error', error: 'token', n: 'n2' });
    for (const bad of ['not json', JSON.stringify({ t: 'post', data: 'abc' }), post('not base64!'), JSON.stringify({ t: 'other' }), post('abc', 'not a nonce!')]) {
      await room.webSocketMessage(friend, bad);
      expect(friend.last).toEqual({ t: 'error', error: 'bad' });
    }
    await room.webSocketMessage(friend, new ArrayBuffer(8));
    expect(friend.last).toEqual({ t: 'error', error: 'bad' });
    await room.webSocketMessage(owner, post('a'.repeat(MAX_MESSAGE + 1)));
    expect(owner.last).toEqual({ t: 'error', error: 'size' });
    // Only the first message was kept and passed on.
    expect((await room.history(0)).map((m) => m.data)).toEqual(['mine']);
    expect(friend.got.filter((x) => x.t === 'msg')).toHaveLength(1);
  });

  it('keeps the newest messages of the last week, and slows a flood', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.parse('2026-12-14T12:00:00Z');
    vi.setSystemTime(start);
    const ctx = state();
    const room = await owned(ctx);
    const pc = new Device();
    await room.join(pc, 0);
    for (let i = 1; i <= KEEP_MESSAGES + 5; i++) {
      vi.setSystemTime(start + i * 3000);
      await room.webSocketMessage(pc, post(`m${i}`));
    }
    const kept = await room.history(0);
    expect(kept).toHaveLength(KEEP_MESSAGES);
    expect(kept[0]).toMatchObject({ id: 6, data: 'm6' });
    vi.setSystemTime(start + (MESSAGE_DAYS + 1) * 86_400_000);
    expect(await room.history(0)).toEqual([]);
    // A week after the last message, they are gone from the server too; the room stays the owner's.
    await room.alarm();
    expect([...ctx.storage.values.keys()]).toEqual(['meta']);
    expect(ctx.storage.alarm).toBeGreaterThan(Date.now() + (KEEP_DAYS - MESSAGE_DAYS - 2) * 86_400_000);

    // A minute's worth, then no more until the minute has passed.
    for (let i = 0; i < MAX_POSTS; i++) await room.webSocketMessage(pc, post('fast'));
    expect(pc.last).toMatchObject({ t: 'msg' });
    await room.webSocketMessage(pc, post('onetoomany', 'n9'));
    expect(pc.last).toEqual({ t: 'error', error: 'rate', n: 'n9' });
    vi.setSystemTime(Date.now() + 61_000);
    await room.webSocketMessage(pc, post('later'));
    expect(pc.last).toMatchObject({ t: 'msg', msg: { data: 'later' } });
  });

  it('is removed by its owner, or when nobody wrote in it for half a year, and the devices in it are told', async () => {
    const ctx = state();
    const room = await owned(ctx);
    const owner = new Device();
    const friend = new Device();
    await room.join(owner, 0);
    await room.join(friend, 0);
    await room.webSocketMessage(owner, post('abc'));
    expect((await ask(room, 'DELETE', 'another-token-another-token')).status).toBe(403);
    expect((await ask(room, 'DELETE')).status).toBe(204);
    expect(friend.closed).toEqual({ code: 4004, reason: 'gone' });
    expect(await room.history(0)).toEqual([]);
    expect([...ctx.storage.values.keys()]).toEqual(['gone']);

    // The id is not taken again: a removed friend cannot make it theirs and write as the player to a
    // device that has not heard of the new room; a device that comes is closed at once.
    expect((await ask(room, 'PUT', 'another-token-another-token')).status).toBe(410);
    const late = new Device();
    await room.join(late, 0);
    expect(late.closed).toEqual({ code: 4004, reason: 'gone' });
    expect(late.got).toEqual([]);
    expect((await ask(room, 'DELETE')).status).toBe(204);
    // After as long again, it is forgotten.
    await room.alarm();
    expect(ctx.storage.values.size).toBe(0);

    vi.useFakeTimers({ toFake: ['Date'] });
    const later = await owned();
    const pc = new Device();
    await later.join(pc, 0);
    await later.webSocketMessage(pc, post('abc'));
    await later.alarm();
    expect(pc.closed).toBeNull();
    vi.setSystemTime(Date.now() + KEEP_DAYS * 86_400_000);
    await later.alarm();
    expect(await later.history(0)).toEqual([]);
    expect(pc.closed).toMatchObject({ code: 4004 });
  });

  it('lets a message older than a week go when the next one comes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const ctx = state();
    const room = await owned(ctx);
    const pc = new Device();
    await room.join(pc, 0);
    await room.webSocketMessage(pc, post('old'));
    vi.setSystemTime(Date.now() + (MESSAGE_DAYS + 1) * 86_400_000);
    await room.webSocketMessage(pc, post('new'));
    expect([...ctx.storage.values.keys()].filter((k) => k.startsWith('m:'))).toEqual(['m:000000000002']);
  });

  it('takes a limited number of devices at a time', async () => {
    const ctx = state();
    const room = new Room(ctx, server().env);
    for (let i = 0; i < MAX_LISTENERS; i++) await room.join(new Device(), 0);
    const full = await room.fetch(new Request(`https://sync.example/v1/rooms/${ID}`, { headers: { upgrade: 'websocket' } }));
    expect(full.status).toBe(429);
  });

  it('lets through only WebSockets from the site, and the owner’s claim and delete', async () => {
    const { call, rooms } = server();
    const roomPath = `/v1/rooms/${ID}?since=4`;
    expect((await call('GET', roomPath)).status).toBe(426);
    expect((await call('GET', roomPath, { upgrade: 'websocket' })).status).toBe(200);
    expect(new URL(rooms[0].url).searchParams.get('since')).toBe('4');
    expect((await call('GET', roomPath, { upgrade: 'websocket', origin: 'https://elsewhere.example' })).status).toBe(403);
    expect((await call('GET', '/v1/rooms/short', { upgrade: 'websocket' })).status).toBe(404);
    expect((await call('POST', roomPath, { token: TOKEN })).status).toBe(405);
    expect((await call('PUT', roomPath)).status).toBe(401);
    expect((await call('DELETE', roomPath)).status).toBe(401);
    const claimed = await call('PUT', roomPath, { token: TOKEN });
    expect(claimed.status).toBe(204);
    expect(claimed.headers.get('access-control-allow-origin')).toBe('https://nahoy93.github.io');
    const removed = await call('DELETE', roomPath, { token: TOKEN });
    expect(removed.status).toBe(204);
    expect(removed.headers.get('access-control-allow-origin')).toBe('https://nahoy93.github.io');
    expect(rooms.map((r) => r.method)).toEqual(['GET', 'PUT', 'DELETE']);
  });
});
