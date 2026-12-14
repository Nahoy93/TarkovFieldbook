/** Talks to the sync server (sync/worker.ts): reads, writes and deletes one encrypted record; makes and removes a chat room. */

let base = String(import.meta.env.VITE_SYNC_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
/** The server's address, set at build time; empty when the site has none (sync is then not offered). */
export const syncServer = () => base;
/** Another server (the tests). */
export const setSyncServer = (url: string) => {
  base = url.replace(/\/+$/, '');
};

export interface SyncRecord {
  version: number;
  updatedAt: string;
  data: string;
}

/** The server answered with an error. */
export class ServerError extends Error {
  status: number;
  constructor(status: number) {
    super(`sync server answered ${status}`);
    this.status = status;
  }
}

/** The server could not be reached: no network, or the server is down. */
export class OfflineError extends Error {}

const url = (id: string) => `${base}/v1/profiles/${id}`;

async function call(id: string, init?: RequestInit, to = url(id)): Promise<Response> {
  try {
    return await fetch(to, init);
  } catch (error) {
    throw new OfflineError(error instanceof Error ? error.message : String(error));
  }
}

/** The record, or null when there is none. */
export async function readRecord(id: string): Promise<SyncRecord | null> {
  const answer = await call(id, { cache: 'no-store' });
  if (answer.status === 404) return null;
  if (!answer.ok) throw new ServerError(answer.status);
  return (await answer.json()) as SyncRecord;
}

/**
 * Writes the record if the server has `version` (null: whatever it has). When it has another, the
 * answer carries what it has (null: no record), to merge with.
 */
export async function writeRecord(
  id: string,
  token: string,
  data: string,
  version: number | null,
): Promise<{ ok: true; version: number; updatedAt: string } | { ok: false; current: SyncRecord | null }> {
  const answer = await call(id, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ data, version }),
  });
  if (answer.status === 409) {
    const body = (await answer.json()) as { version: number; updatedAt: string | null; data: string | null };
    return { ok: false, current: body.data ? { version: body.version, updatedAt: body.updatedAt ?? '', data: body.data } : null };
  }
  if (!answer.ok) throw new ServerError(answer.status);
  const body = (await answer.json()) as { version: number; updatedAt: string };
  return { ok: true, version: body.version, updatedAt: body.updatedAt };
}

/** A chat room's WebSocket address, asking for the messages after number `since`. */
export const roomSocket = (id: string, since: number) => `${base.replace(/^http/, 'ws')}/v1/rooms/${id}?since=${since}`;

const roomCall = (id: string, method: 'PUT' | 'DELETE', token: string) =>
  call(id, { method, headers: { authorization: `Bearer ${token}` } }, `${base}/v1/rooms/${id}`);

/** Makes a new chat room the player's, before any friend gets its link: only the token posts in it. */
export async function claimRoom(id: string, token: string): Promise<void> {
  const answer = await roomCall(id, 'PUT', token);
  if (!answer.ok) throw new ServerError(answer.status);
}

/** Removes a chat room and its messages (only its owner can). */
export async function deleteRoom(id: string, token: string): Promise<void> {
  const answer = await roomCall(id, 'DELETE', token);
  if (!answer.ok && answer.status !== 404) throw new ServerError(answer.status);
}

export async function deleteRecord(id: string, token: string): Promise<void> {
  const answer = await call(id, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
  if (!answer.ok && answer.status !== 404) throw new ServerError(answer.status);
}
