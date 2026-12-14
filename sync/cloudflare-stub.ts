/** The Workers runtime's DurableObject base class, for the tests that run the server in Node. */
export class DurableObject<Env = unknown> {
  ctx: import('./worker.ts').State;
  env: Env;
  constructor(ctx: import('./worker.ts').State, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}

/** The runtime's automatic answer to a message (here only remembered: the tests have no runtime). */
class AutoResponse {
  request: string;
  response: string;
  constructor(request: string, response: string) {
    this.request = request;
    this.response = response;
  }
}
(globalThis as { WebSocketRequestResponsePair?: unknown }).WebSocketRequestResponsePair ??= AutoResponse;
