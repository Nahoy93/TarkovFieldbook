import { describe, expect, it } from 'vitest';
import type { MapData, Objective, QuestPin } from '../data/types.ts';
import { makeTask } from '../domain/testing.ts';
import { linkPins, objectiveOn, pinChoices, pinDone, pinObjectives, questsOnMap } from './quests.ts';

const objective = (id: string, type: string, description: string, extra: Partial<Objective> = {}): Objective => ({ id, type, description, mapIds: [], optional: false, ...extra });
const marked = (title: string, extra: Partial<QuestPin> = {}): QuestPin => ({ mapId: 'reserve', x: 1, y: 2, reason: 'marked', title, ...extra });

describe('objectiveOn', () => {
  it('takes the maps an objective names, else the quest’s map', () => {
    const task = makeTask('q', { mapId: 'reserve', objectives: [objective('a', 'visit', 'Go there'), objective('b', 'visit', 'Go to Woods', { mapIds: ['woods'] })] });
    expect([objectiveOn(task, 0, 'reserve'), objectiveOn(task, 1, 'reserve'), objectiveOn(task, 1, 'woods')]).toEqual([true, false, true]);
  });
});

describe('linking the guides’ places to objectives', () => {
  const fuel = makeTask('a-fuel-matter', {
    mapId: 'reserve',
    objectives: [
      objective('f1', 'mark', 'Mark the first group of fuel tanks with an MS2000 Marker on Reserve'),
      objective('f2', 'mark', 'Mark the second group of fuel tanks with an MS2000 Marker on Reserve'),
      objective('f3', 'extract', 'Survive and extract from the location'),
    ],
  });

  it('links a place to the only objective on its map that sends you to a place', () => {
    const task = makeTask('bad-rep', {
      mapId: 'customs',
      objectives: [
        objective('b1', 'findQuestItem', 'Locate and obtain Secure Folder 0031 in one of the bunkhouses on Customs'),
        objective('b2', 'giveQuestItem', 'Hand over the folder'),
        objective('b3', 'visit', 'Optional look around', { optional: true }),
      ],
    });
    const [pin] = linkPins(task, [marked('Bunkhouse location marked on map', { mapId: 'customs' })]);
    expect(pin.objective).toBe(0);
  });

  it('links by the words the caption or the guide section shares with one objective', () => {
    const task = makeTask('invasive-therapy', {
      mapId: 'lighthouse',
      objectives: [
        objective('i1', 'plantItem', 'Stash any Obdolbos cocktail injector in the med bay at the upper Rogue chalet on Lighthouse'),
        objective('i2', 'plantItem', 'Stash any Obdolbos cocktail injector in the ammo stockpile at the lower Rogue chalet on Lighthouse'),
      ],
    });
    const url = 'https://static.wikia.nocookie.net/x/images/a/ab/Lower.png';
    const pins = linkPins(
      task,
      [marked('Upper chalet location marked on map', { mapId: 'lighthouse' }), marked('Location marked on map', { mapId: 'lighthouse', image: url })],
      [{ url, section: 'Ammo stockpile in the lower chalet' }],
    );
    expect(pins.map((p) => p.objective)).toEqual([0, 1]);
  });

  it('leaves a place unlinked when it could be for several objectives, and offers them all', () => {
    const pins = linkPins(fuel, [marked('Fuel tanks marked on map (1/2)'), marked('Fuel tanks marked on map (2/2)')]);
    expect(pins.map((p) => p.objective)).toEqual([undefined, undefined]);
    expect(pinChoices(fuel, pins[0])).toEqual([0, 1]);
    // The map's name, in every objective, tells them apart from nothing.
    expect(linkPins(fuel, [marked('Reserve marked on map')])[0].objective).toBeUndefined();
  });

  it('keeps the objective a marker gave, and offers nothing for a key’s door', () => {
    const door: QuestPin = { mapId: 'reserve', x: 0, y: 0, reason: 'door', title: 'Room 214' };
    expect(linkPins(fuel, [marked('Here', { objective: 2 }), door]).map((p) => p.objective)).toEqual([2, undefined]);
    expect(pinChoices(fuel, door)).toEqual([]);
  });

  it('counts a place done once every objective it may be for is ticked', () => {
    const [pin] = linkPins(fuel, [marked('Fuel tanks marked on map (1/2)')]);
    expect(pinDone(fuel, pin, { f1: true })).toBe(false);
    expect(pinDone(fuel, pin, { f1: true, f2: true })).toBe(true);
    expect(pinDone(fuel, marked('Here', { objective: 1 }), { f2: true })).toBe(true);
    expect(pinDone(fuel, { mapId: 'reserve', x: 0, y: 0, reason: 'door', title: 'Door' }, { f1: true, f2: true })).toBe(false);
  });

  it('keeps a place approved by hand for several objectives, and is done once they all are', () => {
    // A door the words cannot place, approved for both fuel groups (scripts/data/objective-places.json).
    const shared: QuestPin = { mapId: 'reserve', x: 0, y: 0, reason: 'door', title: 'Room 214', objectives: [0, 1] };
    const [pin] = linkPins(fuel, [shared], [{ url: 'u', caption: 'The second group' }]);
    expect(pin).toBe(shared);
    expect(pinChoices(fuel, pin)).toEqual([0, 1]);
    expect(pinDone(fuel, pin, { f1: true })).toBe(false);
    expect(pinDone(fuel, pin, { f1: true, f2: true })).toBe(true);
    // An objective the quest no longer has is left out.
    expect(pinChoices(fuel, { ...shared, objectives: [1, 7] })).toEqual([1]);
  });

  it('gives the objectives a pin is linked to: its own, those approved, or none', () => {
    expect(pinObjectives(marked('A', { objective: 2 }))).toEqual([2]);
    expect(pinObjectives(marked('B', { objectives: [0, 1] }))).toEqual([0, 1]);
    expect(pinObjectives(marked('C'))).toEqual([]);
  });

  it('links the pins of the quests on a map', () => {
    const task = makeTask('q', { mapId: 'reserve', objectives: [objective('v', 'visit', 'Locate the bunker on Reserve')] });
    const maps = { plans: [], pictures: {}, pins: { q: [marked('Bunker marked on map'), marked('On Woods', { mapId: 'woods' })] } } as unknown as MapData;
    const [here] = questsOnMap([task], 'reserve', maps);
    expect(here.pins).toEqual([{ ...marked('Bunker marked on map'), objective: 0 }]);
  });
});
