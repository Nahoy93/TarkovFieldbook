import { describe, expect, it, vi } from 'vitest';
import { QueryError, request } from './graphql.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const noSleep = () => Promise.resolve();

describe('request', () => {
  it('returns data and passes along API warnings', async () => {
    const fetchImpl = vi.fn(async () => json(200, { data: { tasks: [] }, errors: [{ message: 'partial' }] }));
    await expect(request('{ tasks { id } }', { fetchImpl, sleep: noSleep })).resolves.toEqual({
      data: { tasks: [] },
      warnings: ['partial'],
    });
  });

  it('does not retry a rejected query', async () => {
    const fetchImpl = vi.fn(async () => json(400, { errors: [{ message: 'Cannot query field "nope"' }] }));
    await expect(request('{ nope }', { fetchImpl, sleep: noSleep })).rejects.toBeInstanceOf(QueryError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries server and network errors', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('socket hang up'))
      .mockResolvedValueOnce(json(502, {}))
      .mockResolvedValueOnce(json(200, { data: { maps: [] } }));
    await expect(request('{ maps { id } }', { fetchImpl, sleep: noSleep })).resolves.toMatchObject({ data: { maps: [] } });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('gives up after the last retry', async () => {
    const fetchImpl = vi.fn(async () => json(503, {}));
    await expect(request('{ maps { id } }', { fetchImpl, sleep: noSleep, retries: 1 })).rejects.toThrow('HTTP 503');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
