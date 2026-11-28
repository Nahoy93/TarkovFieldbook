export const ENDPOINT = 'https://api.tarkov.dev/graphql';

/** The API answered, but rejected the query (for example a field that no longer exists). Not retried. */
export class QueryError extends Error {
  readonly name = 'QueryError';
}

export interface RequestOptions {
  endpoint?: string;
  retries?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface QueryResult<T> {
  data: T;
  /** Errors the API reported next to partial data. */
  warnings: string[];
}

interface Body<T> {
  data?: T | null;
  errors?: unknown;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Shortened text for error messages, so a failing run shows what the API answered. */
const snippet = (text: string, max = 300) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
};

function messages(errors: unknown): string[] {
  if (errors === undefined || errors === null) return [];
  const list = Array.isArray(errors) ? errors : [errors];
  return list.map((e) => {
    if (typeof e === 'string') return e;
    const message = (e as { message?: unknown } | null)?.message;
    return typeof message === 'string' && message ? message : snippet(JSON.stringify(e) ?? String(e));
  });
}

export async function request<T>(query: string, options: RequestOptions = {}): Promise<QueryResult<T>> {
  const {
    endpoint = ENDPOINT,
    retries = 2,
    timeoutMs = 90_000,
    fetchImpl = fetch,
    sleep = wait,
  } = options;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(1000 * 2 ** attempt);
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      lastError = error;
      continue;
    }

    if (response.status >= 500 || response.status === 429) {
      lastError = new Error(`HTTP ${response.status}`);
      continue;
    }

    const text = await response.text();
    let body: Body<T>;
    try {
      body = JSON.parse(text) as Body<T>;
    } catch {
      lastError = new Error(`HTTP ${response.status}, not JSON: ${snippet(text, 200)}`);
      continue;
    }

    const errors = messages(body?.errors);
    if (body?.data) return { data: body.data, warnings: errors };
    throw new QueryError(`HTTP ${response.status}: ${errors.join('; ') || `no data in ${snippet(text)}`}`);
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
