import { describe, expect, it } from 'vitest';
import { builtLevel, missingSkills, remainingLevels, stationState } from './hideout.ts';
import { item, makeLevel, makeStation } from './testing.ts';

const generator = makeStation('generator', [
  makeLevel(1, { items: [{ item: item('plug'), count: 2 }] }),
  makeLevel(2, { stations: [{ stationId: 'workbench', level: 1 }] }),
  makeLevel(3, { stations: [{ stationId: 'workbench', level: 2 }] }),
]);
const workbench = makeStation('workbench', [makeLevel(1), makeLevel(2)]);
const stations = [generator, workbench];

describe('hideout stations', () => {
  it('clamps saved levels to what the station has', () => {
    expect(builtLevel(generator, {})).toBe(0);
    expect(builtLevel(generator, { generator: 9 })).toBe(3);
    expect(builtLevel(generator, { generator: -1 })).toBe(0);
    expect(remainingLevels(generator, { generator: 1 }).map((l) => l.level)).toEqual([2, 3]);
  });

  it('shows the next level and which station levels it still needs', () => {
    expect(stationState(generator, stations, {})).toMatchObject({ current: 0, max: 3, next: { level: 1 }, missing: [] });
    expect(stationState(generator, stations, { generator: 1 }).missing).toEqual([{ stationId: 'workbench', level: 1 }]);
    expect(stationState(generator, stations, { generator: 1, workbench: 1 }).missing).toEqual([]);
    expect(stationState(generator, stations, { generator: 3 }).next).toBeUndefined();
  });
});

describe('skills the hideout needs', () => {
  const needs = [
    { name: 'Endurance', level: 1 },
    { name: 'Attention', level: 3 },
  ];
  it('counts skills only once the player has entered one', () => {
    expect(missingSkills(needs, {})).toEqual([]);
    expect(missingSkills(needs, { Endurance: 2 })).toEqual([{ name: 'Attention', level: 3 }]);
    expect(missingSkills(needs, { Endurance: 2, Attention: 3 })).toEqual([]);
  });
});
