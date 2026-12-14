import { describe, expect, it } from 'vitest';
import type { ItemNeed } from '../domain/items.ts';
import { lootAt, lootByPlace, markerPlaces, placeKey } from './loot.ts';

const need = (id: string, foundInRaid = false): ItemNeed =>
  ({ key: foundInRaid ? `${id}:fir` : id, item: { id, name: id }, count: 1, foundInRaid, sources: [], alternatives: [] }) as unknown as ItemNeed;

describe('placeKey', () => {
  it('gives a place one key, as the item pages and the interactive maps write it', () => {
    const same = (a: string, b: string) => expect(placeKey(a)).toBe(placeKey(b));
    same('Weapon box (6x6)', 'Weapon Box');
    same('Technical supply crate', 'Technical Supply Crate');
    same('Sport bag', 'Sports Bag');
    same('Sports bag', 'Sports Bag');
    same('PC block', 'PC');
    same('Plastic suitcase', 'Suitcase');
    same('Buried barrel cache', 'Barrel Cache');
    same('Ground cache', 'Ground Cache');
    same('Dead Scav', 'Body');
    same('Jacket (114 key)', 'Jacket');
    expect(placeKey('Toolbox')).not.toBe(placeKey('Medcase'));
    expect(placeKey('Reshala and his guards')).toBe('reshala and his guards');
  });

  it("knows the places of a map's containers and caches", () => {
    expect(markerPlaces({ kind: 'container', title: 'Weapon Box (4x4)' })).toEqual(['weapon box']);
    expect(markerPlaces({ kind: 'cache', title: 'Barrel Cache' })).toEqual(['barrel cache']);
    // Interchange's caches say not which kind.
    expect(markerPlaces({ kind: 'cache', title: 'Cache' })).toEqual(['barrel cache', 'ground cache']);
    expect(markerPlaces({ kind: 'gun', title: 'Stationary weapon' })).toEqual([]);
    expect(markerPlaces({ kind: 'exit', title: 'ZB-1011' })).toEqual([]);
  });
});

describe('lootByPlace', () => {
  it('lists the needed items each place may hold, each item once', () => {
    const found = { bolts: ['Toolbox', 'Buried barrel cache'], salewa: ['Medcase', 'Ground cache'], hose: ['Toolbox', 'Weapon box (6x2)', 'Weapon box (4x4)'] };
    // The same item, found in raid for one need and not for another.
    const loot = lootByPlace([need('bolts'), need('hose'), need('bolts', true), need('salewa', true), need('nowhere')], found);
    expect([...loot.keys()]).toEqual(['toolbox', 'barrel cache', 'weapon box', 'medcase', 'ground cache']);
    expect(loot.get('toolbox')?.map((n) => n.item.id)).toEqual(['bolts', 'hose']);
    expect(loot.get('weapon box')?.map((n) => n.item.id)).toEqual(['hose']);

    expect(lootAt({ kind: 'container', title: 'Toolbox' }, loot).map((n) => n.item.id)).toEqual(['bolts', 'hose']);
    expect(lootAt({ kind: 'cache', title: 'Cache' }, loot).map((n) => n.item.id)).toEqual(['bolts', 'salewa']);
    expect(lootAt({ kind: 'container', title: 'Safe' }, loot)).toEqual([]);
  });
});
