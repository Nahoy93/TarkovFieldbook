import { describe, expect, it } from 'vitest';
import { mergeEntities, mergeValue } from './merge.ts';

describe('mergeEntities', () => {
  it('adds fields from an optional part to matching entities', () => {
    const base = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    const part = [{ id: 'b', factionName: 'USEC' }, { id: 'a', factionName: 'Any' }];
    expect(mergeEntities(base, part)).toEqual([
      { id: 'a', name: 'A', factionName: 'Any' },
      { id: 'b', name: 'B', factionName: 'USEC' },
    ]);
  });

  it('merges nested objectives by id and hideout levels by level number', () => {
    const base = [{ id: 't', objectives: [{ id: 'o1', type: 'giveItem' }, { id: 'o2', type: 'visit' }] }];
    const part = [{ id: 't', objectives: [{ id: 'o1', count: 3 }, { id: 'o2' }] }];
    expect(mergeEntities(base, part)).toEqual([
      { id: 't', objectives: [{ id: 'o1', type: 'giveItem', count: 3 }, { id: 'o2', type: 'visit' }] },
    ]);

    const station = [{ id: 's', levels: [{ level: 1, itemRequirements: [{ item: { id: 'x', name: 'X' }, count: 2 }] }] }];
    const fir = [{ id: 's', levels: [{ level: 1, itemRequirements: [{ item: { id: 'x' }, attributes: [] }] }] }];
    expect(mergeEntities(station, fir)).toEqual([
      { id: 's', levels: [{ level: 1, itemRequirements: [{ item: { id: 'x', name: 'X' }, count: 2, attributes: [] }] }] },
    ]);
  });

  it('keeps existing values when a part returns null, and drops entries without id', () => {
    expect(mergeEntities([{ id: 'a', map: { id: 'm' } }, null], [{ id: 'a', map: null }, { name: 'no id' }])).toEqual([
      { id: 'a', map: { id: 'm' } },
    ]);
  });

  it('replaces arrays that have no keys', () => {
    expect(mergeValue({ status: ['complete'] }, { status: ['active', 'failed'] })).toEqual({ status: ['active', 'failed'] });
  });
});
