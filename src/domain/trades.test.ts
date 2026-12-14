import { describe, expect, it } from 'vitest';
import type { Barter, Craft, ItemData } from '../data/types.ts';
import { emptyProfile, type Profile } from '../state/profile.ts';
import { canBarter, canCraft, questsOpen, tradeIndex } from './trades.ts';

const craft = (stationId: string, level: number | undefined, gives: string, extra: Partial<Craft> = {}): Craft => ({
  stationId,
  ...(level !== undefined ? { level } : {}),
  needs: [{ id: 'bolts', count: 1 }],
  gives: { id: gives, count: 1 },
  ...extra,
});
const barter = (traderId: string, level: number, gives: string, extra: Partial<Barter> = {}): Barter => ({
  traderId,
  level,
  needs: [{ id: 'bolts', count: 2 }],
  gives: { id: gives, count: 1 },
  ...extra,
});
const data = (crafts: Craft[], barters: Barter[] = []): ItemData => ({ fetchedAt: '2026-12-14', source: 'fixtures', items: {}, found: {}, crafts, barters });
const profile = (extra: Partial<Profile> = {}): Profile => ({ ...emptyProfile(), ...extra });

describe('tradeIndex', () => {
  it("lists a station's crafts by level, and the crafts and trades that give an item", () => {
    const info = data(
      [craft('workbench', 3, 'm4'), craft('workbench', 1, 'bolts'), craft('medstation', 1, 'salewa'), craft('workbench', 2, 'salewa')],
      [barter('prapor', 3, 'salewa'), barter('therapist', 1, 'salewa')],
    );
    const index = tradeIndex(info);
    expect(index.byStation.get('workbench')?.map((c) => c.level)).toEqual([1, 2, 3]);
    expect(index.crafts.get('salewa')?.map((c) => c.stationId)).toEqual(['medstation', 'workbench']);
    expect(index.barters.get('salewa')?.map((b) => b.traderId)).toEqual(['therapist', 'prapor']);
    expect(index.crafts.get('nothing')).toBeUndefined();
    // Built once per data.
    expect(tradeIndex(info)).toBe(index);
  });
});

describe('whether the player can use a craft or trade', () => {
  it('needs the station built to the level (level 1 when the wiki gives none)', () => {
    expect(canCraft(craft('workbench', 2, 'x'), profile({ hideout: { workbench: 1 } }))).toBe(false);
    expect(canCraft(craft('workbench', 2, 'x'), profile({ hideout: { workbench: 2 } }))).toBe(true);
    expect(canCraft(craft('bitcoin-farm', undefined, 'btc'), profile())).toBe(false);
    expect(canCraft(craft('bitcoin-farm', undefined, 'btc'), profile({ hideout: { 'bitcoin-farm': 1 } }))).toBe(true);
  });

  it("needs the trader's loyalty level; every trader starts at 1", () => {
    expect(canBarter(barter('prapor', 1, 'x'), profile())).toBe(true);
    expect(canBarter(barter('prapor', 2, 'x'), profile())).toBe(false);
    expect(canBarter(barter('prapor', 2, 'x'), profile({ traders: { prapor: 2 } }))).toBe(true);
  });

  it('needs one of the quests that unlock it done, or accepted when that is enough', () => {
    const done = { taskIds: ['shortage', 'debut'], status: 'complete' as const };
    expect(questsOpen(undefined, profile())).toBe(true);
    expect(questsOpen(done, profile())).toBe(false);
    expect(questsOpen(done, profile({ tasks: { debut: 'done' } }))).toBe(true);
    expect(questsOpen(done, profile({ started: { shortage: true } }))).toBe(false);
    expect(questsOpen({ ...done, status: 'active' }, profile({ started: { shortage: true } }))).toBe(true);
    // A story chapter is not tracked, so it holds nothing back.
    expect(questsOpen({ chapter: 'The Ticket' }, profile())).toBe(true);

    const locked = craft('workbench', 1, 'x', { unlock: done });
    expect(canCraft(locked, profile({ hideout: { workbench: 1 } }))).toBe(false);
    expect(canCraft(locked, profile({ hideout: { workbench: 1 }, tasks: { shortage: 'done' } }))).toBe(true);
    expect(canBarter(barter('therapist', 1, 'x', { unlock: done }), profile({ tasks: { shortage: 'done' } }))).toBe(true);
  });
});
