/** The sync server's limits, shared by the server and its tests (a Worker's main module may only export handlers). */

/** The longest encrypted text kept, in characters: a profile of all three modes is about 10 to 30 kB. */
export const MAX_DATA = 96 * 1024;
/** A record nobody wrote to for this many days is deleted. */
export const KEEP_DAYS = 180;
