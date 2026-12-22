/**
 * A WebDriver client of just the commands these tests use (the W3C protocol over HTTP), so the
 * tests need nothing installed but Node and the driver itself.
 */
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';

export class WebDriverError extends Error {
  constructor(error, message) {
    super(`${error}: ${message}`);
    this.name = 'WebDriverError';
    this.error = error;
  }
}

/** The longest one request may take, in milliseconds: no test waits that long inside the page. */
const PATIENCE = 120_000;

async function call(base, method, path, body, patience = PATIENCE) {
  let response;
  let text;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json; charset=utf-8' },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A driver that never answers fails the test that asked, and does not hold up the whole run.
      signal: AbortSignal.timeout(patience),
    });
    text = await response.text();
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new WebDriverError('no answer', `${method} ${path}: the driver did not answer in ${patience / 1000} s`);
    throw error;
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new WebDriverError('bad answer', `${method} ${path}: ${response.status} ${text.slice(0, 300)}`);
  }
  const value = json.value;
  if (!response.ok || (value && typeof value === 'object' && 'error' in value && 'message' in value)) {
    throw new WebDriverError(value?.error ?? String(response.status), value?.message ?? text.slice(0, 300));
  }
  return value;
}

export class Session {
  constructor(base, id) {
    this.base = base;
    this.id = id;
  }

  /** Starts the app named in `capabilities` and returns its session. */
  static async start(base, capabilities) {
    // The first start of the system's web view on a fresh computer can take a while.
    const value = await call(base, 'POST', '/session', { capabilities: { alwaysMatch: capabilities } }, 180_000);
    return new Session(base, value.sessionId);
  }

  cmd(method, path, body) {
    return call(this.base, method, `/session/${this.id}${path}`, body);
  }

  /** Closes the app. */
  async end() {
    await this.cmd('DELETE', '').catch(() => undefined);
  }

  url() {
    return this.cmd('GET', '/url');
  }

  title() {
    return this.cmd('GET', '/title');
  }

  go(url) {
    return this.cmd('POST', '/url', { url });
  }

  /** Runs a function body in the page; `arguments` are `args`. */
  run(script, ...args) {
    return this.cmd('POST', '/execute/sync', { script, args });
  }

  /**
   * Runs an async function body in the page and waits for what it returns; a throw comes back as
   * `{ threw: message }`.
   */
  async wait(script, ...args) {
    const wrapped = `const done = arguments[arguments.length - 1];
      (async () => { ${script} }).apply(null, Array.prototype.slice.call(arguments, 0, -1))
        .then((value) => done({ value }), (error) => done({ threw: String(error && error.message ? error.message : error) }));`;
    const out = await this.cmd('POST', '/execute/async', { script: wrapped, args });
    if (out && 'threw' in out) return { threw: out.threw };
    return out?.value;
  }

  /** The window as a PNG. */
  async screenshot() {
    return Buffer.from(await this.cmd('GET', '/screenshot'), 'base64');
  }

  async find(css) {
    const found = await this.cmd('POST', '/element', { using: 'css selector', value: css });
    return found[ELEMENT];
  }

  async findAll(css) {
    const found = await this.cmd('POST', '/elements', { using: 'css selector', value: css });
    return found.map((e) => e[ELEMENT]);
  }

  click(element) {
    return this.cmd('POST', `/element/${element}/click`, {});
  }

  text(element) {
    return this.cmd('GET', `/element/${element}/text`);
  }

  type(element, text) {
    return this.cmd('POST', `/element/${element}/value`, { text });
  }

  setWindow(width, height) {
    return this.cmd('POST', '/window/rect', { width, height });
  }
}

/** Waits until `look` gives something truthy, asking again every `every` ms; throws after `patience` ms. */
export async function until(what, look, patience = 15000, every = 150) {
  const end = Date.now() + patience;
  let last;
  for (;;) {
    try {
      last = await look();
      if (last) return last;
    } catch (error) {
      last = error;
    }
    if (Date.now() > end) throw new Error(`Waited ${patience} ms for ${what}. Last: ${last instanceof Error ? last.message : JSON.stringify(last)}`);
    await new Promise((r) => setTimeout(r, every));
  }
}
