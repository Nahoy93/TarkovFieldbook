/** For the tests: the sync server in memory, with the real one's rules (sync/worker.ts). */
import { vi } from 'vitest';
import type { GameMode } from '../data/types.ts';
import { emptyProfile, MODES, type Profile } from '../state/profile.ts';
import { newKey, randomText, seal } from './crypto.ts';
import { forFriends, type FriendPayload } from './merge.ts';

export function fakeServer(base: string) {
  const records = new Map<string, { token: string; version: number; updatedAt: string; data: string }>();
  const writes: string[] = [];
  const reply = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const id = url.slice(`${base}/v1/profiles/`.length);
    const token = String((init.headers as Record<string, string> | undefined)?.authorization ?? '').replace('Bearer ', '');
    const stored = records.get(id);
    const method = init.method ?? 'GET';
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
  async function share(name: string, pvp: Partial<Profile>, mode: GameMode = 'pvp') {
    const id = randomText();
    const key = newKey();
    const profiles = Object.fromEntries(MODES.map((m) => [m, forFriends({ ...emptyProfile(), ...(m === mode ? pvp : {}) })]));
    const payload: FriendPayload = { v: 1, name, updatedAt: new Date().toISOString(), profiles: profiles as FriendPayload['profiles'] };
    records.set(id, { token: randomText(24), version: 1, updatedAt: payload.updatedAt, data: await seal(key, payload) });
    return { id, key };
  }

  return { records, writes, fetch, share };
}
