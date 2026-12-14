import { describe, expect, it } from 'vitest';
import type { ObjectivePlace } from '../data/objective-places.ts';
import { isSaved, savePlaces, type PlacesFile } from './review.ts';

const place = (map: string, x: number, objectives: string[], extra: Partial<ObjectivePlace> = {}): ObjectivePlace => ({ map, x, y: 20, objectives, why: 'The guide.', ...extra });

describe('saving in the review view', () => {
  const file: PlacesFile = {
    about: 'About.',
    made: '2026-12-01',
    quests: {
      provocation: [place('interchange', 1, ['Locate the store']), place('customs', 2, ['Locate the dorm'])],
      zebra: [place('woods', 3, ['Locate the camp'])],
    },
  };

  it('replaces the places of one quest on one map, tidied, and keeps the rest', () => {
    const saved = savePlaces(
      file,
      { quest: 'provocation', map: 'interchange', places: [{ map: 'interchange', why: ' The panel. ', objectives: [' Mark the panel '], y: 20.6, x: 10.4, r: 39.5, title: '  ', picture: 'Panel.png' }] },
      '2026-12-14',
    );
    expect(saved.made).toBe('2026-12-14');
    expect(saved.quests.provocation).toEqual([place('customs', 2, ['Locate the dorm']), { map: 'interchange', x: 10, y: 21, objectives: ['Mark the panel'], r: 40, picture: 'Panel.png', why: 'The panel.' }]);
    // One order of fields, for small diffs.
    expect(Object.keys(saved.quests.provocation[1])).toEqual(['map', 'x', 'y', 'objectives', 'r', 'picture', 'why']);
    expect(saved.quests.zebra).toBe(file.quests.zebra);
    expect(file.quests.provocation).toHaveLength(2);
  });

  it('removes a quest with no places left, and keeps the quests in order', () => {
    const added = savePlaces(file, { quest: 'alpha', map: 'woods', places: [place('woods', 5, ['Go'])] }, '2026-12-14');
    expect(Object.keys(added.quests)).toEqual(['alpha', 'provocation', 'zebra']);
    const removed = savePlaces(added, { quest: 'zebra', map: 'woods', places: [] }, '2026-12-14');
    expect(Object.keys(removed.quests)).toEqual(['alpha', 'provocation']);
  });

  it('takes only saves whose places have their map, a point, objectives and a why', () => {
    const good = { quest: 'q', map: 'woods', places: [place('woods', 1, ['Go'], { r: 40, title: 'Camp' })] };
    expect(isSaved(good)).toBe(true);
    expect(isSaved({ quest: 'q', map: 'woods', places: [] })).toBe(true);
    const bad = (extra: Partial<ObjectivePlace>) => isSaved({ ...good, places: [{ ...good.places[0], ...extra }] });
    expect([bad({ why: '  ' }), bad({ objectives: [] }), bad({ objectives: [''] }), bad({ map: 'customs' }), bad({ x: Number.NaN }), bad({ r: 0 }), bad({ title: '' })]).toEqual(Array(7).fill(false));
    expect([isSaved(undefined), isSaved({ quest: '', map: 'woods', places: [] }), isSaved({ quest: 'q', map: 'woods' })]).toEqual([false, false, false]);
  });
});
