/**
 * Where the player is, from a screenshot taken in the game: the game names each screenshot after the
 * time, the position and the rotation ("2026-12-14[20-15]_-123.45, 6.78, 90.12_0.0, 0.70711, 0.0,
 * 0.70711_12.34 (0).png"). A map's position transform (MapPlan.position) turns the position into a
 * point on its picture.
 */
import type { MapPlan, MapPosition } from '../data/types.ts';

/** A screenshot shows where the player is for this long (about a raid): older ones are from another raid. */
export const FRESH = 30 * 60_000;

export interface Shot {
  /** The file's name. */
  name: string;
  /** When it was taken, to the minute, in the computer's time. */
  at: Date;
  x: number;
  y: number;
  z: number;
  /** The rotation (a quaternion: x, y, z, w). */
  q: [number, number, number, number];
}

const NUM = String.raw`(-?\d+(?:\.\d+)?(?:[eE]-?\d+)?)`;
const SEP = String.raw`,\s*`;
const SHOT = new RegExp(
  String.raw`^(\d{4})-(\d{2})-(\d{2})\[(\d{2})-(\d{2})\]_${NUM}${SEP}${NUM}${SEP}${NUM}_${NUM}${SEP}${NUM}${SEP}${NUM}${SEP}${NUM}(?:[_ ].*)?\.(?:png|jpe?g|bmp)$`,
  'i',
);

/** A screenshot's time, position and rotation from its name, or null for any other file. */
export function parseShot(name: string): Shot | null {
  const m = SHOT.exec(name);
  if (!m) return null;
  const n = m.slice(1).map(Number);
  if (n.some((v) => !Number.isFinite(v))) return null;
  const [year, month, day, hour, minute, x, y, z, qx, qy, qz, qw] = n;
  return { name, at: new Date(year, month - 1, day, hour, minute), x, y, z, q: [qx, qy, qz, qw] };
}

/** The point on the map's picture for a position in the game (x and z, in metres). */
export function toPicture(p: MapPosition, x: number, z: number): [number, number] {
  const gx = p.flip ? -x : x;
  return [p.a * gx - p.b * z + p.tx, p.b * gx + p.a * z + p.ty];
}

/**
 * Where the player looks, as an angle on the picture in degrees (0 is right, 90 is down, as the
 * picture's y grows downwards). The game is a Unity game: forward is +z, and the rotation turns it.
 */
export function headingOn(p: MapPosition, [qx, qy, qz, qw]: Shot['q']): number | undefined {
  const fx = 2 * (qx * qz + qw * qy);
  const fz = 1 - 2 * (qx * qx + qy * qy);
  if (Math.hypot(fx, fz) < 1e-6) return undefined;
  const gx = p.flip ? -fx : fx;
  return (Math.atan2(p.b * gx + p.a * fz, p.a * gx - p.b * fz) * 180) / Math.PI;
}

/** Where the screenshot puts the player on this map, if the map has a transform and the point is on it. */
export function placeShot(plan: Pick<MapPlan, 'width' | 'height' | 'position'>, shot: Pick<Shot, 'x' | 'z' | 'q'>): { x: number; y: number; heading?: number } | null {
  if (!plan.position) return null;
  const [x, y] = toPicture(plan.position, shot.x, shot.z);
  if (x < 0 || y < 0 || x > plan.width || y > plan.height) return null;
  return { x, y, heading: headingOn(plan.position, shot.q) };
}

/** A screenshot's place in time, to compare as text: the time in its name, then the number in brackets. */
export function shotOrder(shot: Pick<Shot, 'name' | 'at'>): string {
  const count = /\((\d+)\)\.[a-z]+$/i.exec(shot.name)?.[1] ?? '0';
  return `${shot.at.getTime().toString().padStart(15, '0')}:${count.padStart(6, '0')}`;
}

/** The newest screenshot among some file names (by the time in the name, then the number in brackets). */
export function newestShot(names: Iterable<string>): Shot | null {
  let best: Shot | null = null;
  let bestKey = '';
  for (const name of names) {
    const shot = parseShot(name);
    if (!shot) continue;
    const key = shotOrder(shot);
    if (key > bestKey) {
      best = shot;
      bestKey = key;
    }
  }
  return best;
}
