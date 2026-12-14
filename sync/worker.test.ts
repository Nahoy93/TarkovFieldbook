import { describe, expect, it } from 'vitest';
import { KEEP_DAYS, MAX_DATA } from './limits.ts';
import worker, { Profile, type Env, type Storage } from './worker.ts';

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

/** The server with its objects in memory, and a way to call it. */
function server(origins = 'https://nahoy93.github.io') {
  const objects = new Map<string, Profile>();
  const storages = new Map<string, Memory>();
  const env: Env = {
    ORIGINS: origins,
    PROFILES: {
      idFromName: (name) => name,
      get: (id) => {
        const key = String(id);
        if (!objects.has(key)) {
          const storage = new Memory();
          storages.set(key, storage);
          objects.set(key, new Profile({ storage }, env));
        }
        return objects.get(key)!;
      },
    },
  };
  const call = (method: string, path: string, options: { token?: string; body?: unknown; origin?: string | null } = {}) => {
    const headers: Record<string, string> = {};
    if (options.origin !== null) headers.origin = options.origin ?? 'https://nahoy93.github.io';
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    return worker.fetch(new Request(`https://sync.example${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) }), env);
  };
  return { call, objects, storages };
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
