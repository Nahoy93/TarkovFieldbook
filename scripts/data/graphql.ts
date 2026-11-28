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
  errors?: { message?: string }[];
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function messages(errors: Body<unknown>['errors']): string[] {
  return (errors ?? []).map((e) => e?.message ?? 'unknown error');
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

    let body: Body<T>;
    try {
      body = (await response.json()) as Body<T>;
    } catch {
      lastError = new Error(`HTTP ${response.status}: response was not JSON`);
      continue;
    }

    const errors = messages(body.errors);
    if (body.data) return { data: body.data, warnings: errors };
    throw new QueryError(errors.join('; ') || `HTTP ${response.status} without data`);
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
