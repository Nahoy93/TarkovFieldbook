/** The part of the Workers runtime's own module that the server uses (the runtime provides it). */
declare module 'cloudflare:workers' {
  export class DurableObject<Env = unknown> {
    ctx: { storage: import('./worker.ts').Storage };
    env: Env;
    constructor(ctx: { storage: import('./worker.ts').Storage }, env: Env);
  }
}
