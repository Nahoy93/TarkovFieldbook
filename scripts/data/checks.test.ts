import { describe, expect, it } from 'vitest';
import type { ChangedQuest, MapData } from '../../src/data/types.ts';
import { buildSnapshot } from './build.ts';
import type { GuidePlaces } from './build-maps.ts';
import { guideCheck, guideWarnings, pictureFile, placesWarnings } from './checks.ts';
import { FIXTURE_GUIDE_PLACES, fixtureBundle, fixtureMapData } from './fixtures.ts';

const TODAY = '2026-12-14';
const url = (file: string) => `https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images/a/ab/${file}/revision/latest`;

describe('pictureFile', () => {
  it('reads the file name from a wiki picture address', () => {
    expect(pictureFile(url('Checking_Map.png'))).toBe('Checking Map.png');
    expect(pictureFile(url('Quest%27s_map.png'))).toBe("Quest's map.png");
    expect(pictureFile('https://example.com/picture.png')).toBe('');
  });
});

describe('guideCheck', () => {
  const setup = async () => {
    const maps = await fixtureMapData(TODAY);
    const pvp = buildSnapshot(await fixtureBundle(TODAY), 'pvp', TODAY);
    return { maps, pvp, published: structuredClone(maps) };
  };
  // Every mode reports the same quest; only objectives count, and only for quests with marked places.
  const changed: ChangedQuest[] = [
    { id: 'checking', name: 'Checking', what: ['objectives'] },
    { id: 'checking', name: 'Checking', what: ['objectives', 'level'] },
    { id: 'bp-depot', name: 'BP Depot', what: ['objectives'] },
  ];

  it('finds new map pictures without places, places no guide shows and changed quests with places', async () => {
    const { maps, pvp, published } = await setup();
    maps.pictures.checking?.push({ url: url('Checking_second_map.png'), caption: 'The second truck marked on the map' });
    published.pictures.checking?.push({ url: url('Old_map.png') });
    const guide: GuidePlaces = { ...FIXTURE_GUIDE_PLACES, 'old map.png': { map: 'customs', places: [[1, 2, 3]] } };

    const check = guideCheck(maps, [pvp], guide, published, changed);
    expect(check.newPictures).toEqual([{ file: 'Checking second map.png', quests: ['checking'] }]);
    expect(check.unused).toEqual(['old map.png']);
    expect(check.changed.map((q) => q.id)).toEqual(['checking']);
    expect(guideWarnings(check).map(([title]) => title)).toEqual(['New guide map pictures without places', 'Guide places no guide shows', 'Quests with guide places changed']);
  });

  it('leaves out pictures the published data had, and those that have places', async () => {
    const { maps, pvp, published } = await setup();
    const old = { url: url('Checking_second_map.png'), caption: 'Marked on the map' };
    maps.pictures.checking?.push(old);
    published.pictures.checking?.push(old);
    expect(guideCheck(maps, [pvp], FIXTURE_GUIDE_PLACES, published).newPictures).toEqual([]);
  });

  it('without the published maps, checks only the changed quests', async () => {
    const { maps, pvp } = await setup();
    const empty: MapData = { ...maps, pictures: {}, pins: {} };
    expect(guideCheck(maps, [pvp], FIXTURE_GUIDE_PLACES, undefined, changed)).toMatchObject({ newPictures: [], unused: [], changed: [{ id: 'checking' }] });
    expect(guideCheck(empty, [pvp], FIXTURE_GUIDE_PLACES, undefined, changed).changed).toEqual([]);
    expect(guideWarnings({ newPictures: [], unused: [], changed: [] })).toEqual([]);
  });
});

describe('placesWarnings', () => {
  it('warns about approved places whose quest or objective is gone, and not about the others', async () => {
    const pvp = buildSnapshot(await fixtureBundle(TODAY), 'pvp', TODAY);
    const place = (objectives: string[]) => ({ map: 'customs', x: 1, y: 2, objectives, why: 'Test.' });
    expect(placesWarnings({ checking: [place(['Find the Bronze pocket watch on Customs'])] }, [pvp])).toEqual([]);
    const [[title, text]] = placesWarnings({ checking: [place(['Find the silver watch'])], gone: [place(['Anything'])] }, [pvp]);
    expect(title).toBe('Approved places that no longer apply');
    expect(text).toContain('checking: "Find the silver watch"');
    expect(text).toContain('gone (no such quest)');
  });
});
