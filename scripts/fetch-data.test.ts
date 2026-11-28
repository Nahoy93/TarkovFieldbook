import { describe, expect, it } from 'vitest';
import hideoutStations from '../fixtures/raw/hideoutStations.json' with { type: 'json' };
import maps from '../fixtures/raw/maps.json' with { type: 'json' };
import tasks from '../fixtures/raw/tasks.json' with { type: 'json' };
import traders from '../fixtures/raw/traders.json' with { type: 'json' };
import { QueryError } from './data/graphql.ts';
import { fetchLive } from './fetch-data.ts';

const rows: Record<string, unknown[]> = { tasks, traders, hideoutStations, maps };

/** A fake API: answers every root with the fixture rows, and rejects queries containing `reject`. */
const fakeApi = (reject: RegExp[] = []) => {
  const seen: string[] = [];
  const send = async (query: string) => {
    seen.push(query);
    if (reject.some((r) => r.test(query))) throw new QueryError(`Cannot query field (${reject.find((r) => r.test(query))})`);
    const root = query.match(/^\{ (\w+)\(/)?.[1] ?? '';
    return { data: { [root]: rows[root] }, warnings: [] };
  };
  return { send, seen };
};

describe('fetchLive', () => {
  it('fetches every part and records it as ok', async () => {
    const api = fakeApi();
    const data = await fetchLive('pve', api.send);
    expect(data.meta).toMatchObject({ mode: 'pve', source: 'tarkov.dev', counts: { tasks: 14, traders: 7, stations: 4, maps: 3 } });
    expect(Object.values(data.meta.parts).every((s) => s === 'ok')).toBe(true);
    expect(api.seen.every((q) => q.includes('gameMode: pve'))).toBe(true);
  });

  it('keeps going when an optional part is rejected, and tries alternative field sets', async () => {
    const api = fakeApi([/factionName/, /items \{ id name shortName iconLink \} count foundInRaid/]);
    const data = await fetchLive('pvp', api.send);
    expect(data.meta.parts['tasks.flags']).toMatch(/^failed: Cannot query field/);
    expect(data.meta.parts['tasks.objectiveItems']).toBe('ok');
    expect(api.seen.some((q) => q.includes('item { id name shortName iconLink } count foundInRaid'))).toBe(true);
    expect(data.tasks.length).toBe(14);
  });

  it('fails when a required part is rejected', async () => {
    const api = fakeApi([/hideoutStations\(/]);
    await expect(fetchLive('pvp', api.send)).rejects.toThrow('required query "hideout" failed');
  });
});
