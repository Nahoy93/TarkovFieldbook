/** The game's quest ids, as it writes them to its logs ("5936d90786f7742b1420ba5b"). */
export const GAME_ID = /^[0-9a-f]{24}$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Game id → wiki id, from a public/data/game-ids.json (see scripts/data/game-ids.ts); nothing when
 * the value is not one. Entries that are not a game id and a wiki id are left out.
 */
export function gameIdTable(value: unknown): Record<string, string> | undefined {
  if (!isObject(value) || !isObject(value.tasks)) return undefined;
  const entries = Object.entries(value.tasks).filter((e): e is [string, string] => GAME_ID.test(e[0]) && typeof e[1] === 'string' && /^[a-z0-9-]+$/.test(e[1]));
  return entries.length ? Object.fromEntries(entries) : undefined;
}
