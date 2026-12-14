import { afterEach, describe, expect, it, vi } from 'vitest';
import { useShots } from '../app/shots.ts';
import type { MapPlan } from '../data/types.ts';
import { parseShot } from '../map/position.ts';
import { mapShown, watchPosition } from './position.ts';

// Pixels are metres on both maps; Woods is the larger.
const plan = (width: number, height: number) => ({ width, height, position: { flip: false, a: 1, b: 0, tx: 0, ty: 0, error: 0 } }) as unknown as MapPlan;
const customs = plan(4000, 2000);
const woods = plan(7000, 7000);
const shot = (time: string, x: number, z: number) => parseShot(`2026-12-14[${time}]_${x}, 2, ${z}_0, 0.70711, 0, 0.70711_9.81 (0).png`)!;
const at = (time: string) => new Date(2026, 11, 14, Number(time.slice(0, 2)), Number(time.slice(3))).toISOString();

let stop: (() => void) | null = null;
afterEach(() => {
  stop?.();
  useShots.setState({ on: false, folder: '', found: 0, shot: null, resume: null });
});

describe("the player's position for friends", () => {
  it('places each new screenshot on the map shown when it came, and takes it away when the player stops', () => {
    const share = vi.fn();
    mapShown('customs', undefined);
    stop = watchPosition(share);

    // Following again at the start, before the map page: placed once a map is shown.
    useShots.setState({ on: true, shot: shot('20-01', 1000, 500) });
    expect(share).not.toHaveBeenCalled();
    mapShown('customs', customs);
    expect(share).toHaveBeenLastCalledWith({ mapId: 'customs', mode: 'pvp', x: 1000, z: 500, q: [0, 0.70711, 0, 0.70711], at: at('20-01') });

    // Looking at another map does not move it.
    mapShown('woods', woods);
    expect(share).toHaveBeenCalledTimes(1);

    // A new one comes with Woods shown; then one that is not on Woods: the player is somewhere else.
    useShots.setState({ shot: shot('20-05', 5000, 6000) });
    expect(share).toHaveBeenLastCalledWith(expect.objectContaining({ mapId: 'woods', x: 5000, z: 6000 }));
    useShots.setState({ shot: shot('20-09', 9000, 6000) });
    expect(share).toHaveBeenLastCalledWith(null);

    // The folder is looked at again without a new screenshot: nothing new.
    useShots.setState({ found: 4 });
    expect(share).toHaveBeenCalledTimes(3);

    useShots.setState({ on: false, shot: null });
    expect(share).toHaveBeenLastCalledWith(null);
    expect(share).toHaveBeenCalledTimes(4);
  });

  it('takes it away when the raid ends, and places the next screenshot again', () => {
    const share = vi.fn();
    mapShown('customs', customs);
    stop = watchPosition(share);
    useShots.setState({ on: true, shot: shot('20-01', 1000, 500) });
    expect(share).toHaveBeenLastCalledWith(expect.objectContaining({ mapId: 'customs', x: 1000 }));

    // Raid mode ended (still following): friends no longer see it, also on the next map shown.
    useShots.setState({ shot: null });
    expect(share).toHaveBeenLastCalledWith(null);
    mapShown('woods', woods);
    expect(share).toHaveBeenCalledTimes(2);

    // The next raid's first screenshot.
    useShots.setState({ shot: shot('20-40', 5000, 6000) });
    expect(share).toHaveBeenLastCalledWith(expect.objectContaining({ mapId: 'woods', x: 5000 }));
  });

  it('places a screenshot that the map shown could not place on the next map that can', () => {
    const share = vi.fn();
    mapShown('customs', customs);
    stop = watchPosition(share);
    useShots.setState({ on: true, shot: shot('20-01', 5000, 6000) });
    expect(share).toHaveBeenLastCalledWith(null);
    mapShown('woods', woods);
    expect(share).toHaveBeenLastCalledWith(expect.objectContaining({ mapId: 'woods', x: 5000 }));
  });
});
