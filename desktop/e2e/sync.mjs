/**
 * The sync server for the tests: the server's own code (sync/worker.ts), run on this computer with
 * what it keeps held in memory. The app in the tests talks to it as the real app talks to the real
 * server, the records over HTTP and the chat over WebSockets, and nothing leaves this computer.
 *
 * The server is written for Cloudflare's runtime, so three things stand in for it here. Its runtime
 * module is the stand-in its own tests use (sync/cloudflare-stub.ts). Each record and each room is
 * one object with its storage in memory, given one call at a time as the runtime gives them. And a
 * WebSocket is taken here and handed to the room's own `join` and `webSocketMessage`: Node has no
 * WebSocketPair for the room's `fetch` to make one with. Every request, a WebSocket's too, first
 * goes through the server's own `fetch`, so the tests meet the same answers as the real app.
 */
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { REPO, SYNC_PORT, SYNC_URL } from './site.mjs';

const file = (name) => pathToFileURL(join(REPO, 'sync', name)).href;
registerHooks({
  resolve: (specifier, context, next) => (specifier === 'cloudflare:workers' ? { url: file('cloudflare-stub.ts'), shortCircuit: true } : next(specifier, context)),
});
const { default: worker, Profile, Room } = await import(file('worker.ts'));
const { MAX_LISTENERS } = await import(file('limits.ts'));

/** An object's storage, in memory (as in the server's own tests). */
class Memory {
  values = new Map();
  alarm = null;
  async get(key) {
    return structuredClone(this.values.get(key));
  }
  async put(key, value) {
    this.values.set(key, structuredClone(value));
  }
  async delete(key) {
    return this.values.delete(key);
  }
  async list({ prefix = '', start = '', limit = Infinity } = {}) {
    const keys = [...this.values.keys()].filter((k) => k.startsWith(prefix) && k >= start).sort().slice(0, limit);
    return new Map(keys.map((k) => [k, structuredClone(this.values.get(k))]));
  }
  async deleteAll() {
    this.values.clear();
  }
  async setAlarm(time) {
    this.alarm = time;
  }
  async deleteAlarm() {
    this.alarm = null;
  }
}

/** One record or one room: the server's object for it, its storage and the WebSockets it holds. */
class Held {
  storage = new Memory();
  sockets = new Set();
  /** The message the runtime answers by itself (the room's ping), once the room has named it. */
  auto = null;
  queue = Promise.resolve();

  constructor(Kind, env) {
    this.object = new Kind(
      {
        storage: this.storage,
        acceptWebSocket: (ws) => void this.sockets.add(ws),
        getWebSockets: () => [...this.sockets],
        setWebSocketAutoResponse: (pair) => {
          this.auto = pair;
        },
      },
      env,
    );
  }

  /** Runs a call when the calls before it are done: an object gets one at a time. */
  one(call) {
    const run = this.queue.then(call);
    this.queue = run.catch(() => undefined);
    return run;
  }
}

/** A request as the server's code takes it. */
async function toRequest(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) if (typeof value === 'string') headers.set(name, value);
  const body = Buffer.concat(chunks);
  return new Request(`${SYNC_URL}${request.url}`, { method: request.method, headers, ...(body.length && { body }) });
}

/**
 * Starts the server on the port the test site was built with (SYNC_PORT), for the pages of
 * `origins`. Returns what the tests look at, and `close`.
 */
export async function serveSync({ origins }) {
  const profiles = new Map();
  const rooms = new Map();
  const asked = [];
  const hold = (all, Kind, id) => {
    if (!all.has(id)) all.set(id, new Held(Kind, env));
    return all.get(id);
  };
  const env = {
    ORIGINS: origins.join(','),
    PROFILES: {
      idFromName: (name) => name,
      get: (id) => {
        const held = hold(profiles, Profile, id);
        return { fetch: (request) => held.one(() => held.object.fetch(request)) };
      },
    },
    ROOMS: {
      idFromName: (name) => name,
      get: (id) => {
        const held = hold(rooms, Room, id);
        return {
          // A WebSocket's request stops here with a yes or a "full": `listen` hands the socket to the room.
          fetch: (request) => (request.method === 'GET' ? new Response(null, { status: held.sockets.size >= MAX_LISTENERS ? 429 : 200 }) : held.one(() => held.object.fetch(request))),
        };
      },
    },
  };

  const sockets = new WebSocketServer({ noServer: true });

  const answer = async (request, response) => {
    asked.push(`${request.method} ${request.url}`);
    try {
      const out = await worker.fetch(await toRequest(request), env);
      response.writeHead(out.status, Object.fromEntries(out.headers));
      response.end(Buffer.from(await out.arrayBuffer()));
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  };

  /** A device asks to listen to a room: asked of the server's own code first, then given to the room. */
  const listen = async (request, socket, head) => {
    asked.push(`WS ${request.url}`);
    let allowed;
    try {
      allowed = await worker.fetch(await toRequest(request), env);
    } catch {
      allowed = { status: 500 };
    }
    if (allowed.status !== 200) {
      socket.end(`HTTP/1.1 ${allowed.status} Refused\r\nconnection: close\r\n\r\n`);
      return;
    }
    const url = new URL(request.url, SYNC_URL);
    const held = hold(rooms, Room, url.pathname.split('/').pop());
    const since = Math.floor(Number(url.searchParams.get('since'))) || 0;
    sockets.handleUpgrade(request, socket, head, (ws) => {
      // The socket as a room holds it: sending to one that has closed fails, as in the runtime.
      const device = {
        send: (message) => {
          if (ws.readyState !== ws.OPEN) throw new Error('closed');
          ws.send(message);
        },
        close: (code, reason) => ws.close(code, reason),
      };
      ws.on('message', (data, binary) => {
        const message = binary ? data : data.toString();
        if (held.auto && message === held.auto.request) ws.send(held.auto.response);
        else void held.one(() => held.object.webSocketMessage(device, message)).catch(() => undefined);
      });
      ws.on('close', () => held.sockets.delete(device));
      ws.on('error', () => held.sockets.delete(device));
      void held.one(() => held.object.join(device, since)).catch(() => undefined);
    });
  };

  // "localhost" is this computer by either kind of address, and a web view may try either first.
  const servers = [];
  for (const host of ['127.0.0.1', '::1']) {
    const server = createServer(answer);
    server.on('upgrade', listen);
    try {
      await new Promise((done, failed) => server.once('error', failed).listen(SYNC_PORT, host, done));
      servers.push(server);
    } catch (error) {
      // A computer without the newer kind of address has only the first.
      if (host === '127.0.0.1' || error.code === 'EADDRINUSE') throw error;
    }
  }

  return {
    url: SYNC_URL,
    /** What the server was asked, oldest first: "PUT /v1/profiles/<id>", "WS /v1/rooms/<id>?since=0". */
    asked,
    /** Everything the server keeps, as text: what somebody who had the server could read. */
    kept: () => JSON.stringify([...profiles, ...rooms].map(([id, held]) => [id, [...held.storage.values]])),
    close: async () => {
      for (const ws of sockets.clients) ws.terminate();
      for (const server of servers) {
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
      }
    },
  };
}
