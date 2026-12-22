/**
 * The player's position on their own devices: the computer that plays writes where the newest
 * screenshot puts the player into a small record of its own, and the player's other devices read it
 * while their map shows, so a phone can be the map beside the screen.
 *
 * The record's address, its token and its key are all worked out from the key of the player's own
 * record, which only their devices have: nothing more is kept or sent to pair the devices, the
 * server needs nothing new, and it cannot read the position. Friends never get this record; what
 * they see is in their shares (engine.ts).
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { FRESH } from '../map/position.ts';
import { deleteRecord, readRecord, syncServer, writeRecord } from './api.ts';
import { seal, toBase64Url, unseal } from './crypto.ts';
import { readPosition, type SharedPosition } from './merge.ts';
import { useSync } from './state.ts';

/** How often a device reads the position while there is one, and while there is none. */
export const SPOT_EVERY = 5_000;
export const SPOT_IDLE = 30_000;

export interface Spot {
  id: string;
  token: string;
  key: string;
}

const spots = new Map<string, Promise<Spot>>();

/** One part of the record's link: a hash of the own record's key with the part's name, so no part gives another. */
async function part(key: string, name: string, bytes: number): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`tarkovfieldbook spot ${name}:${key}`)));
  return toBase64Url(hash.slice(0, bytes));
}

/** The position record that belongs to an own record's key: the same on every device that has the key. */
export function spotOf(key: string): Promise<Spot> {
  let spot = spots.get(key);
  if (!spot) {
    spot = Promise.all([part(key, 'id', 16), part(key, 'token', 24), part(key, 'key', 32)]).then(([id, token, k]) => ({ id, token, key: k }));
    spots.set(key, spot);
    spot.catch(() => spots.delete(key));
  }
  return spot;
}

interface SpotState {
  /** Where the player is, as another of their devices wrote it, while it is from the raid going on. */
  pos: SharedPosition | null;
}

/** What the player's other device says of where they are (not kept between starts). */
export const useSpot = create<SpotState>(() => ({ pos: null }));

/** The own record's key, when this device syncs, the server is there and the player wants the position on their devices. */
function mine(): string | null {
  const s = useSync.getState();
  return syncServer() && s.me && s.ownDevices && s.status !== 'gone' ? s.me.key : null;
}

/** This device wrote the position the record holds now: it is the one to take it away again. */
let wrote = false;
interface Write {
  /** The own record's key when the write was asked for (the player may leave sync right after). */
  key: string;
  pos: SharedPosition | null;
}
let next: Write | null = null;
/** A write that failed (no network): tried again with the next sync round. */
let owed: Write | null = null;
let writing: Promise<void> | null = null;

async function write({ key, pos }: Write) {
  const spot = await spotOf(key);
  await writeRecord(spot.id, spot.token, await seal(spot.key, { v: 1, at: new Date().toISOString(), ...(pos && { pos }) }), null);
  wrote = !!pos;
}

/**
 * Writes the player's position for their own devices (null: none any more), the newest last. A
 * device that never wrote one takes none away: it would take away the one another device wrote.
 */
export function shareWithDevices(pos: SharedPosition | null): Promise<void> {
  const key = mine();
  if (!key || (!pos && !wrote && !owed)) return writing ?? Promise.resolve();
  next = { key, pos };
  writing ??= (async () => {
    while (next) {
      const now = next;
      next = null;
      owed = null;
      try {
        await write(now);
      } catch {
        // No network or no server now: the newest one is owed.
        owed = next ?? now;
      }
    }
  })().finally(() => {
    writing = null;
  });
  return writing;
}

/** Tries a write again that failed before (the sync engine calls it when the server answers again). */
export function retrySpot(): Promise<void> {
  const again = owed;
  if (!again) return Promise.resolve();
  // A position owed for too long is no longer where the player is.
  return shareWithDevices(again.pos && Date.now() - Date.parse(again.pos.at) <= FRESH ? again.pos : null);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads what the player's other device wrote: a position from the raid going on, or none. */
export async function readSpot(): Promise<void> {
  const key = mine();
  if (!key) {
    if (useSpot.getState().pos) useSpot.setState({ pos: null });
    return;
  }
  const spot = await spotOf(key);
  const record = await readRecord(spot.id);
  const value = record ? await unseal(spot.key, record.data) : null;
  const pos = isObject(value) && value.v === 1 ? readPosition(value.pos) : null;
  const now = pos && Date.now() - Date.parse(pos.at) <= FRESH ? pos : null;
  if (JSON.stringify(now) !== JSON.stringify(useSpot.getState().pos)) useSpot.setState({ pos: now });
}

/**
 * Reads the position from the player's other device while `on` (a map shows, and this device does
 * not place the player itself): often while there is a position, seldom while there is none, and
 * not at all while the page is out of sight.
 */
export function useSpotReading(on: boolean, read: () => Promise<void> = readSpot) {
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let round = 0;
    const look = async () => {
      const me = ++round;
      if (timer) clearTimeout(timer);
      timer = null;
      if (document.visibilityState === 'hidden') return;
      await read().catch(() => undefined);
      // Stopped, or shown again while this read was under way: that one goes on.
      if (me === round) timer = setTimeout(() => void look(), useSpot.getState().pos ? SPOT_EVERY : SPOT_IDLE);
    };
    const shown = () => void look();
    document.addEventListener('visibilitychange', shown);
    void look();
    return () => {
      round += 1;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', shown);
      useSpot.setState({ pos: null });
    };
  }, [on, read]);
}

/** The player's choice: their position on their own devices, or not. Turned off, the one this device wrote is taken away. */
export async function setOwnDevices(on: boolean): Promise<void> {
  if (!on) {
    await shareWithDevices(null);
    useSpot.setState({ pos: null });
  }
  useSync.setState({ ownDevices: on });
  if (!on) return;
  const { position } = useSync.getState();
  if (position && Date.now() - Date.parse(position.at) <= FRESH) await shareWithDevices(position);
}

/** Removes the position record from the server (the player deletes everything they sync). */
export async function deleteSpot(key: string): Promise<void> {
  const spot = await spotOf(key);
  await deleteRecord(spot.id, spot.token);
  wrote = false;
  owed = null;
}

/** For the tests: done when the position that is being written is written. */
export const spotWritten = (): Promise<void> => writing ?? Promise.resolve();

/** For the tests: as if the app had just started. */
export function resetSpot() {
  wrote = false;
  next = null;
  owed = null;
  writing = null;
  useSpot.setState({ pos: null });
}
