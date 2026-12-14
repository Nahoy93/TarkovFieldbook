/** The server answered with an error status that retrying will not fix (for example 404). */
export class HttpError extends Error {
  readonly name = 'HttpError';
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface GetOptions {
  retries?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Extra request headers, such as a user agent. */
  headers?: Record<string, string>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Shortened text for error messages, so a failing run shows what the server answered. */
export const snippet = (text: string, max = 200) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
};

/**
 * Fetches and parses a JSON document. Network errors, 429, 5xx and cut-off bodies are retried
 * (3 s, 9 s, 27 s apart); other error statuses fail at once with HttpError.
 */
export function getJson(url: string, options: GetOptions = {}): Promise<unknown> {
  return requestJson(url, undefined, options);
}

/** Like getJson, but sends `body` as JSON in a POST (a GraphQL query, say). */
export function postJson(url: string, body: unknown, options: GetOptions = {}): Promise<unknown> {
  return requestJson(url, JSON.stringify(body), options);
}

async function requestJson(url: string, body: string | undefined, options: GetOptions): Promise<unknown> {
  const { retries = 3, timeoutMs = 120_000, fetchImpl = fetch, sleep = wait, headers = {} } = options;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(1000 * 3 ** attempt);
    let response: Response;
    let text: string;
    try {
      response = await fetchImpl(url, {
        ...(body === undefined ? {} : { method: 'POST', body }),
        headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      lastError = new Error(`${url}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }

    if (response.status === 429 || response.status >= 500) {
      lastError = new Error(`HTTP ${response.status} for ${url}: ${snippet(text)}`);
      continue;
    }
    if (!response.ok) throw new HttpError(response.status, `HTTP ${response.status} for ${url}: ${snippet(text)}`);

    try {
      return JSON.parse(text) as unknown;
    } catch {
      lastError = new Error(`${url} did not return JSON (${text.length} bytes): ${snippet(text)}`);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
