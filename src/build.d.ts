/** Set per build in vite.config.ts. */
declare const __BUILD_ID__: string;

interface ImportMetaEnv {
  /** The sync server's address (see sync/README.md), set at build time; empty or missing when the site has none. */
  readonly VITE_SYNC_URL?: string;
}
