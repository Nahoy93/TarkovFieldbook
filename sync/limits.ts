/** The sync server's limits, shared by the server and its tests (a Worker's main module may only export handlers). */

/** The longest encrypted text kept, in characters: a profile of all three modes is about 10 to 30 kB. */
export const MAX_DATA = 96 * 1024;
/** A record nobody wrote to for this many days is deleted (a chat room too). */
export const KEEP_DAYS = 180;

/** The longest encrypted chat message, in characters (the app's 500 characters of text take under 1 kB). */
export const MAX_MESSAGE = 4096;
/** How many of a room's messages are kept: the newest. */
export const KEEP_MESSAGES = 100;
/** How long a message is given to a device that connects, in days. */
export const MESSAGE_DAYS = 7;
/** How many connections one room takes at a time (each friend's devices, and the player's own). */
export const MAX_LISTENERS = 64;
/** How many messages a room takes in a minute. */
export const MAX_POSTS = 30;
