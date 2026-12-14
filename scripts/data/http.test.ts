import { describe, expect, it } from 'vitest';
import { HttpError, getJson, postJson } from './http.ts';

/** A fetch that answers with the given responses in order, repeating the last; an Error is thrown instead. */
const fakeFetch = (answers: (() => Response | Error)[]) => {
  let calls = 0;
  const fetchImpl = (async () => {
    const answer = answers[Math.min(calls, answers.length - 1)]();
    calls += 1;
    if (answer instanceof Error) throw answer;
    return answer;
  }) as typeof fetch;
  return { fetchImpl, calls: () => calls };
};

const noWait = async () => {};
const json = (body: unknown) => () => new Response(JSON.stringify(body));
const text = (body: string, status = 200) => () => new Response(body, { status });

describe('getJson', () => {
  it('returns the parsed document', async () => {
    const { fetchImpl } = fakeFetch([json({ data: { a: 1 } })]);
    expect(await getJson('https://x/a', { fetchImpl, sleep: noWait })).toEqual({ data: { a: 1 } });
  });

  it('retries network errors, 5xx and cut-off bodies', async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => {
      waits.push(ms);
    };
    const api = fakeFetch([() => new Error('ECONNRESET'), text('busy', 503), text('{"data":'), json([1])]);
    expect(await getJson('https://x/a', { fetchImpl: api.fetchImpl, sleep })).toEqual([1]);
    expect(api.calls()).toBe(4);
    expect(waits).toEqual([3000, 9000, 27000]);
  });

  it('fails at once with HttpError on other error statuses', async () => {
    const api = fakeFetch([text('Not Found', 404)]);
    const error = await getJson('https://x/a', { fetchImpl: api.fetchImpl, sleep: noWait }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 404, message: 'HTTP 404 for https://x/a: Not Found' });
    expect(api.calls()).toBe(1);
  });

  it('gives up after the retries with the last error', async () => {
    const api = fakeFetch([text('<html>Bad gateway</html>', 502)]);
    await expect(getJson('https://x/a', { fetchImpl: api.fetchImpl, sleep: noWait, retries: 2 })).rejects.toThrow(
      'HTTP 502 for https://x/a: <html>Bad gateway</html>',
    );
    expect(api.calls()).toBe(3);
  });
});

describe('postJson', () => {
  it('sends the body as JSON in a POST', async () => {
    let seen: RequestInit | undefined;
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      seen = init;
      return new Response('{"data":{"ok":true}}');
    }) as typeof fetch;
    expect(await postJson('https://x/graphql', { query: '{ a }' }, { fetchImpl, sleep: noWait })).toEqual({ data: { ok: true } });
    expect(seen).toMatchObject({ method: 'POST', body: '{"query":"{ a }"}' });
    expect(seen?.headers).toMatchObject({ 'content-type': 'application/json', accept: 'application/json' });
  });
});
