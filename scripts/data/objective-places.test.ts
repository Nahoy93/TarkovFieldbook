import { describe, expect, it } from 'vitest';
import type { QuestPin } from '../../src/data/types.ts';
import { applyPlaces, isPlace, objectivesOf, placesCheck, type ObjectivePlace } from './objective-places.ts';

const TEXTS = ['Locate the Kiba Arms store on Interchange', 'Locate the saferoom on Interchange', 'Hand over the item'];
const MAPS = new Set(['interchange', 'customs']);
const pin = (title: string, x: number, y: number, extra: Partial<QuestPin> = {}): QuestPin => ({ mapId: 'interchange', x, y, reason: 'door', title, ...extra });
const place = (x: number, y: number, objectives: string[], extra: Partial<ObjectivePlace> = {}): ObjectivePlace => ({ map: 'interchange', x, y, objectives, why: 'The guide says so.', ...extra });

describe('places approved by hand', () => {
  it('links the pin at an approved place to its objective, over the link the words gave', () => {
    const pins = [pin('Kiba Arms door', 100, 200, { objective: 1 }), pin('Saferoom panel', 900, 900)];
    const out = applyPlaces(TEXTS, pins, [place(110, 190, [TEXTS[0]])], MAPS);
    expect(out.map((p) => p.objective)).toEqual([0, undefined]);
    expect(pins[0].objective).toBe(1);
  });

  it('links a place several objectives share to them all', () => {
    const [door] = applyPlaces(TEXTS, [pin('Kiba Arms door', 100, 200, { objective: 0 })], [place(100, 200, [TEXTS[0], TEXTS[1]])], MAPS);
    expect(door.objective).toBeUndefined();
    expect(door.objectives).toEqual([0, 1]);
  });

  it('adds a place added by hand that no pin is at, with its name, area and guide picture', () => {
    const images = new Map([['Saferoom.png', 'https://img/Saferoom.png']]);
    const out = applyPlaces(
      TEXTS,
      [pin('Kiba Arms door', 100, 200)],
      [place(2000, 1500, [TEXTS[1]], { r: 60, title: 'The saferoom', picture: 'Saferoom.png' }), place(10, 10, [TEXTS[1]], { map: 'customs', r: 40 }), place(500, 500, [TEXTS[0]])],
      MAPS,
      (file) => images.get(file),
    );
    expect(out.slice(1)).toEqual([
      { mapId: 'interchange', x: 2000, y: 1500, reason: 'marked', title: 'The saferoom', r: 60, image: 'https://img/Saferoom.png', objective: 1 },
      { mapId: 'customs', x: 10, y: 10, reason: 'marked', title: 'Placed by hand from the guide', r: 40, objective: 1 },
    ]);
    // A place without an area was a pin's: with the pin gone, it is not added.
    expect(out).toHaveLength(3);
  });

  it('finds a pin within the area of a place, or within a little of its point', () => {
    const door = pin('Door', 100, 100);
    expect(isPlace(door, place(135, 100, []))).toBe(true);
    expect(isPlace(door, place(150, 100, []))).toBe(false);
    expect(isPlace(door, place(150, 100, [], { r: 60 }))).toBe(true);
    expect(isPlace(door, place(100, 100, [], { map: 'customs' }))).toBe(false);
  });

  it('reads the objectives by their text, loosely, and leaves out those the quest no longer has', () => {
    expect(objectivesOf(TEXTS, place(0, 0, ['locate the KIBA ARMS store, on Interchange', 'Find the old stash']))).toEqual([0]);
    // No objective left, or a map that is not there: nothing changes.
    const pins = [pin('Door', 0, 0, { objective: 2 })];
    expect(applyPlaces(TEXTS, pins, [place(0, 0, ['Find the old stash']), place(0, 0, [TEXTS[0]], { map: 'factory' })], MAPS)).toEqual(pins);
  });

  it('warns about places for quests, objectives or pins that are gone, once each', () => {
    const quests = new Map([['provocation', TEXTS]]);
    const places = {
      provocation: [place(0, 0, [TEXTS[0], 'Find the old stash']), place(5, 5, ['Find the old stash']), place(900, 900, [TEXTS[1]]), place(3000, 3000, [TEXTS[1]], { r: 50 })],
      'old-quest': [place(0, 0, ['Anything'])],
    };
    expect(placesCheck(places, quests)).toEqual(['provocation: "Find the old stash"', 'old-quest (no such quest)']);
    // With the pins: the door approved at 900, 900 is gone; the place added by hand has its pin.
    const pins = { provocation: [pin('Door', 0, 0), pin('Added', 3000, 3000, { reason: 'marked', r: 50 })] };
    expect(placesCheck(places, quests, pins)).toEqual(['provocation: "Find the old stash"', 'provocation: no pin at 900, 900 on interchange', 'old-quest (no such quest)']);
  });
});
