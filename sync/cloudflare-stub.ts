/** The Workers runtime's DurableObject base class, for the tests that run the server in Node. */
export class DurableObject<Env = unknown> {
  ctx: { storage: import('./worker.ts').Storage };
  env: Env;
  constructor(ctx: { storage: import('./worker.ts').Storage }, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}
