import { describe, expect, it } from 'vitest';
import { boxType, layerOf } from './layers.ts';

describe('boxType', () => {
  it('gives one name to a type the wiki writes several ways', () => {
    const type = (title: string, kind: 'container' | 'gun' = 'container') => boxType({ kind, title });
    expect(['Weapon box (6x2)', 'Weapon Box (4x4)', 'Weapon Box 5x5)'].map((t) => type(t))).toEqual(['Weapon box', 'Weapon box', 'Weapon box']);
    expect(['Safe (locked)', 'First USEC safe (locked)', "Kruglov's Safe (Black)"].map((t) => type(t))).toEqual(['Safe', 'Safe', 'Safe']);
    expect(['Weapon Locker with Safe', 'Weapon locker with safe'].map((t) => type(t))).toEqual(['Weapon locker', 'Weapon locker']);
    expect(['Dead Scav', 'PMC Body', 'Lab Technician Body'].map((t) => type(t))).toEqual(['Body', 'Body', 'Body']);
    expect(['Jacket (114 key)', 'Grenade box', 'Grenade Box', 'Wooden Toolbox', 'Toolbox (locked)'].map((t) => type(t))).toEqual([
      'Jacket',
      'Grenade box',
      'Grenade box',
      'Toolbox',
      'Toolbox',
    ]);
  });

  it('keeps other titles without their details, and puts stationary weapons together', () => {
    expect(boxType({ kind: 'container', title: 'Sports Bag' })).toBe('Sports Bag');
    expect(boxType({ kind: 'container', title: 'Cash Register (locked)' })).toBe('Cash register');
    expect(boxType({ kind: 'container', title: 'PC' })).toBe('PC');
    expect(boxType({ kind: 'gun', title: 'NSV "Utyos" heavy machine gun' })).toBe('Stationary weapon');
  });
});

describe('layers', () => {
  it('has a layer each for cultists, raiders and sniper scavs', () => {
    expect((['cultist', 'raider', 'sniper'] as const).map((kind) => layerOf(kind).id)).toEqual(['cultists', 'raiders', 'snipers']);
  });
});
