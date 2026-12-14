import { describe, expect, it } from 'vitest';
import type { GameData, MapData, Objective, QuestPin, Task } from '../../src/data/types.ts';
import { makeTask } from '../../src/domain/testing.ts';
import { propose, reviewCases, wordsOf } from './proposals.ts';

const objective = (id: string, type: string, description: string, extra: Partial<Objective> = {}): Objective => ({ id, type, description, mapIds: [], optional: false, ...extra });
const pin = (title: string, x: number, y: number, extra: Partial<QuestPin> = {}): QuestPin => ({ mapId: 'interchange', x, y, reason: 'door', title, ...extra });
const SECTION = 'https://img/Kiba.png';

const provocation = makeTask('provocation', {
  name: 'Provocation',
  mapId: 'interchange',
  wiki: 'https://wiki/Provocation',
  objectives: [
    objective('p1', 'visit', 'Locate the Kiba Arms store on Interchange'),
    objective('p2', 'mark', 'Mark the saferoom panel with an MS2000 Marker on Interchange'),
    objective('p3', 'giveItem', 'Hand over the item'),
  ],
});
const done = makeTask('done', { name: 'Done', mapId: 'interchange', objectives: [objective('d1', 'visit', 'Locate the bunker on Interchange')] });
const zeta = makeTask('zeta', { name: 'Zeta', mapId: 'customs', objectives: [objective('z1', 'plantItem', 'Stash a flash drive in the dorms on Customs')] });
const factory = makeTask('far', { name: 'Far', mapId: 'factory', objectives: [objective('f1', 'visit', 'Locate the office on Factory')] });

const maps = {
  plans: [{ mapId: 'interchange' }, { mapId: 'customs' }],
  pictures: { provocation: [{ url: SECTION, caption: 'The store', section: 'Kiba Arms' }] },
  pins: {
    provocation: [pin('Kiba Arms inner door', 100, 100), pin('Saferoom panel', 2000, 1500), pin('Location marked on map', 300, 300, { reason: 'marked', image: SECTION })],
    done: [pin('Bunker', 50, 50, { objective: 0 })],
    zeta: [pin('Dorm room 214', 10, 10, { mapId: 'customs' })],
    far: [pin('Office', 1, 1, { mapId: 'factory' })],
  },
} as unknown as MapData;
const mode = (tasks: Task[]) => ({ tasks, maps: [] }) as unknown as GameData;

describe('the proposals for the review view', () => {
  it('reads the words that tell objectives apart', () => {
    expect([...wordsOf("The Kiba's store marked on map (1/2), on the second floor of Interchange", new Set(['interchange']))]).toEqual(['kiba', 'store', 'second', 'floor']);
  });

  it('proposes the objective that shares the most words with a pin, or all that share as many', () => {
    const skip = new Set(['interchange']);
    expect(propose(provocation, pin('Kiba Arms inner door', 0, 0), [0, 1], [], skip)).toEqual({ proposed: [0], words: ['kiba', 'arms'] });
    // The words of the guide picture the pin comes from count too.
    expect(propose(provocation, pin('Location marked on map', 0, 0, { image: SECTION }), [0, 1], [{ url: SECTION, section: 'Saferoom panel' }], skip).proposed).toEqual([1]);
    expect(propose(provocation, pin('Room 3', 0, 0), [0, 1], [], skip)).toEqual({ proposed: [], words: [] });
  });

  it('lists the quests on a map where an objective has no place of its own, with what each pin is for now and could be', () => {
    const cases = reviewCases(maps, [mode([provocation, done, zeta, factory]), mode([provocation])]);
    expect(cases.map((c) => `${c.map}/${c.quest}`)).toEqual(['customs/zeta', 'interchange/provocation']);
    const [, c] = cases;
    expect(c).toMatchObject({ name: 'Provocation', wiki: 'https://wiki/Provocation', loose: [] });
    expect(c.objectives.map((o) => o.state)).toEqual(['own', 'none', undefined]);
    expect(c.pins.map(({ now, offers, proposed, words, approved }) => ({ now, offers, proposed, words, approved }))).toEqual([
      { now: [], offers: [], proposed: [0], words: ['kiba', 'arms'], approved: undefined },
      { now: [], offers: [], proposed: [1], words: ['saferoom', 'panel'], approved: undefined },
      // The guide's place the section links: as it is.
      { now: [0], offers: [0], proposed: [0], words: [], approved: undefined },
    ]);
  });

  it('marks the pins approved by hand, keeps approved places no pin is at, and with `all` lists every quest', () => {
    const text = provocation.objectives[1].description;
    const approved = {
      provocation: [
        { map: 'interchange', x: 2010, y: 1490, objectives: [text], why: 'The panel.' },
        { map: 'interchange', x: 5000, y: 5000, r: 40, objectives: [text], why: 'Added by hand after the data was made.' },
        { map: 'customs', x: 1, y: 1, objectives: [text], why: 'Another map.' },
      ],
    };
    const c = reviewCases(maps, [mode([provocation, done])], approved).find((x) => x.quest === 'provocation')!;
    expect(c.pins[1].approved).toEqual({ place: approved.provocation[0], at: [1] });
    expect(c.loose).toEqual([{ place: approved.provocation[1], at: [1] }]);
    expect(reviewCases(maps, [mode([provocation, done])], approved, true).map((x) => x.quest)).toEqual(['done', 'provocation']);
  });
});
