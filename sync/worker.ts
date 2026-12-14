/**
 * TarkovFieldbook's sync server, a Cloudflare Worker. It keeps the progress that players share
 * between their own devices and with friends, and it cannot read it: the app encrypts the progress
 * with a key that only the links carry, and the server keeps the encrypted text, a version and when
 * it last changed. See sync/README.md.
 *
 *   GET    /v1/profiles/:id   the encrypted text, its version and when it changed (404: none)
 *   PUT    /v1/profiles/:id   { data, version } with "Authorization: Bearer <token>": stores the text
 *                             if `version` is the stored one (null: whatever it is); 409 with the
 *                             stored one if not, so the app can merge; the first PUT sets the token
 *   DELETE /v1/profiles/:id   with the token: removes it (stops the sharing)
 *
 * Each id is a Durable Object, so the writes to one id come one at a time. A record nobody wrote to
 * for 180 days is deleted.
 */

import { DurableObject } from 'cloudflare:workers';
import { KEEP_DAYS, MAX_DATA } from './limits.ts';

/** The parts of a Durable Object's storage this uses (the KV calls, in SQLite-backed objects too). */
export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(time: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface Env {
  PROFILES: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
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
    const id = /^\/v1\/profiles\/([^/]+)$/.exec(new URL(request.url).pathname)?.[1];
    if (!id || !ID.test(id)) return json({ error: 'not found' }, 404, headers);
    if (!['GET', 'PUT', 'DELETE'].includes(request.method)) return json({ error: 'method' }, 405, headers);
    if (request.method !== 'GET' && !TOKEN.test(bearer(request))) return json({ error: 'token' }, 401, headers);
    if (Number(request.headers.get('content-length') ?? 0) > MAX_DATA + 1024) return json({ error: 'size' }, 413, headers);
    const answer = await env.PROFILES.get(env.PROFILES.idFromName(id)).fetch(request);
    const out = new Response(answer.body, answer);
    for (const [name, value] of Object.entries(headers)) out.headers.set(name, value);
    return out;
  },
};
