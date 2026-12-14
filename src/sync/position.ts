/**
 * The player's position for friends: each new screenshot from the raid, placed on the map the player
 * has open on the map page, or had open last (a screenshot's name has no map). Friends see it where
 * the player's own map shows it.
 */
import { useShots } from '../app/shots.ts';
import type { MapPlan } from '../data/types.ts';
import { placeShot, type Shot } from '../map/position.ts';
import { useStore } from '../state/store.ts';
import type { SharedPosition } from './merge.ts';

let shown: { mapId: string; plan: MapPlan } | null = null;
let onShown: (() => void) | null = null;

/** The map page shows a map (one without a picture can place nothing). */
export function mapShown(mapId: string, plan: MapPlan | undefined) {
  shown = plan ? { mapId, plan } : null;
  onShown?.();
}

/** Where a screenshot puts the player on the map shown, or null when that map cannot place it. */
function place(shot: Shot): SharedPosition | null {
  if (!shown || !placeShot(shown.plan, shot)) return null;
  return { mapId: shown.mapId, mode: useStore.getState().settings.mode, x: shot.x, z: shot.z, q: shot.q, at: shot.at.toISOString() };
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
    if (!shown) return;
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
