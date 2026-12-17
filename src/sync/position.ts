/**
 * The player's position for friends: each new screenshot from the raid, placed on the map the player
 * has open on the map page, or had open last (a screenshot's name has no map). Friends see it where
 * the player's own map shows it. The Windows app knows the raid's map from the game's log, and
 * places the screenshots there whatever map the player looks at.
 */
import { useShots } from '../app/shots.ts';
import type { MapPlan } from '../data/types.ts';
import { placeShot, type Shot } from '../map/position.ts';
import { useStore } from '../state/store.ts';
import type { SharedPosition } from './merge.ts';

let shown: { mapId: string; plan: MapPlan } | null = null;
/** The map of the raid the game is in, when the game's log has told it (one without a picture can place nothing). */
let raid: { mapId: string; plan?: MapPlan } | null = null;
let onShown: (() => void) | null = null;

/** The map page shows a map (one without a picture can place nothing). */
export function mapShown(mapId: string, plan: MapPlan | undefined) {
  shown = plan ? { mapId, plan } : null;
  onShown?.();
}

/** The game is in a raid on this map, or (null) in none that the app knows the map of. */
export function raidOn(mapId: string | null, plan?: MapPlan) {
  raid = mapId ? { mapId, plan } : null;
  onShown?.();
}

/** The map that places the screenshots: the raid's when it is known, else the one shown. */
const placing = () => raid ?? shown;

/** Where a screenshot puts the player on that map, or null when the map cannot place it. */
function place(shot: Shot): SharedPosition | null {
  const on = placing();
  if (!on?.plan || !placeShot(on.plan, shot)) return null;
  return { mapId: on.mapId, mode: useStore.getState().settings.mode, x: shot.x, z: shot.z, q: shot.q, at: shot.at.toISOString() };
}

/**
 * Gives `share` each new screenshot's position, on the map shown when it came, or on the first map
 * shown after it that can place it; null when the player stops following or ends raid mode (the
 * screenshot leaves the map), or when a new screenshot is not on the map shown (the player is
 * somewhere else now). Looking at other maps does not move a screenshot already placed.
 */
export function watchPosition(share: (pos: SharedPosition | null) => void): () => void {
  let placed: string | null = null;
  const off = useShots.subscribe((s, before) => {
    if (!s.on) {
      if (before.on) {
        placed = null;
        share(null);
      }
      return;
    }
    if (s.shot === before.shot) return;
    if (!s.shot) {
      // Taken off the map (the raid is over): friends no longer see it either.
      placed = null;
      share(null);
      return;
    }
    // No map shown yet (the folder was followed again at the start): the map page places it.
    if (!placing()) return;
    const pos = place(s.shot);
    placed = pos ? s.shot.name : null;
    share(pos);
  });
  onShown = () => {
    const { on, shot } = useShots.getState();
    if (!on || !shot || shot.name === placed) return;
    const pos = place(shot);
    if (!pos) return;
    placed = shot.name;
    share(pos);
  };
  onShown();
  return () => {
    off();
    onShown = null;
  };
}
