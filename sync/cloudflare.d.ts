/** The part of the Workers runtime's own module that the server uses (the runtime provides it). */
declare module 'cloudflare:workers' {
  export class DurableObject<Env = unknown> {
    ctx: import('./worker.ts').State;
    env: Env;
    constructor(ctx: import('./worker.ts').State, env: Env);
  }
}

/** The runtime's two ends of a new WebSocket: the first goes back to the browser, the second stays. */
declare const WebSocketPair: { new (): { 0: WebSocket; 1: WebSocket } };

/** A message the runtime answers by itself, without waking a Durable Object that sleeps. */
declare class WebSocketRequestResponsePair {
  constructor(request: string, response: string);
}

/** The runtime's answer to a WebSocket request carries the browser's end. */
interface ResponseInit {
  webSocket?: WebSocket | null;
}
