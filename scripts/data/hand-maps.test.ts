import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { buildMapData } from './build-maps.ts';
import { handWarnings, uploadOf, withHandPlaces, type HandMaps } from './hand-maps.ts';
import { NEAR, type ObjectivePlaces } from './objective-places.ts';
import { BUNKER, HAND, STAMP, bunkerWiki } from './hand-maps.sample.ts';
import { fileKey, type WikiBundle } from './wiki.ts';

const build = (wiki: WikiBundle, hand: HandMaps = HAND) => buildMapData(wiki, 'wiki', {}, {}, undefined, {}, hand);

describe('a map made by hand', () => {
  it('is the plan of a location the wiki has no interactive map of: the picture at its own size, without markers', async () => {
    const data = build(await bunkerWiki());
    expect(data.plans.find((p) => p.mapId === 'bunker')).toEqual({
      mapId: 'bunker',
      image: expect.stringMatching(/\/Bunker_Ingame_Map\.png\/revision\/latest\?cb=20261226211740$/),
      width: 2048,
      height: 1024,
      markers: [],
      // What the app says beside the map: the picture's heading on the wiki's page, the day and the note.
      hand: { picture: 'Ingame Map', made: '2027-01-01', note: 'The picture shows the laboratory floor only.' },
    });
    // The wiki's own maps are as they were.
    expect(data.plans.find((p) => p.mapId === 'customs')).toMatchObject({ wiki: 'https://escapefromtarkov.fandom.com/wiki/Map:Customs' });
    expect(build(await bunkerWiki(), {}).plans.map((p) => p.mapId)).toEqual(['customs']);
  });

  it('puts its places on their quests, linked to their objectives, with the guide picture that shows them', async () => {
    const data = build(await bunkerWiki());
    expect(data.pins['server-hunt']).toEqual([
      { mapId: 'bunker', x: 797, y: 1081, reason: 'marked', title: 'Server Room (P1)', r: 50, objective: 0, image: expect.stringMatching(/\/Bunker_Server_Room\.png\/revision\/latest$/) },
      { mapId: 'bunker', x: 1001, y: 837, reason: 'marked', title: 'Lobby (G1)', r: 55, objective: 1 },
    ]);
  });

  it('steps aside, places and all, for an interactive map of the wiki', async () => {
    // Customs has an interactive map, and its page shows this picture under "Maps".
    const wiki = await bunkerWiki();
    const key = fileKey('re3mrCustoms2.jpg');
    wiki.images.set(key, `${wiki.images.get(key)}?cb=${STAMP}`);
    const hand: HandMaps = {
      customs: {
        made: '2027-01-01',
        picture: 're3mrCustoms2.jpg',
        uploaded: STAMP,
        width: 1000,
        height: 1000,
        quests: { checking: [{ x: 500, y: 500, r: 40, title: 'A room of the other picture', objectives: ['Find the Bronze pocket watch on Customs'], why: 'Made for the other picture.' }] },
      },
    };
    const data = build(wiki, hand);
    const customs = data.plans.filter((p) => p.mapId === 'customs');
    expect(customs).toHaveLength(1);
    expect(customs[0]).toMatchObject({ width: 4097, height: 2142, wiki: 'https://escapefromtarkov.fandom.com/wiki/Map:Customs' });
    expect(customs[0].hand).toBeUndefined();
    expect(data.pins.checking.map((p) => p.title)).toEqual(['Tanker Truck']);
    expect(withHandPlaces({}, hand, data.plans)).toEqual({});
  });

  it('is left out when the wiki has another upload of the picture than the one it was made for', async () => {
    const data = build(await bunkerWiki('20270105101500'));
    expect(data.plans.map((p) => p.mapId)).toEqual(['customs']);
    expect(data.pins['server-hunt']).toBeUndefined();
  });

  it('is left out when the location page no longer shows the picture under its maps', async () => {
    const data = build(await bunkerWiki(STAMP, BUNKER.replace('===Ingame Map===\n[[File:Bunker Ingame Map.png|800px|link={{filepath:Bunker Ingame Map.png}}]]', '===Ingame Map===\n[[File:Bunker Hatch.png|800px]]')));
    expect(data.plans.map((p) => p.mapId)).toEqual(['customs']);
    expect(data.pins['server-hunt']).toBeUndefined();
  });

  it('adds the places of the maps in use to the places approved by hand, for the build and for the checks of the data written by hand', async () => {
    const data = build(await bunkerWiki());
    const approved: ObjectivePlaces = {
      checking: [{ map: 'customs', x: 2290, y: 1090, objectives: ['Find the Bronze pocket watch on Customs'], why: 'The watch is in the tanker truck.' }],
      'server-hunt': [{ map: 'customs', x: 10, y: 20, r: 30, title: 'Where it is handed over', objectives: ['Hand over the server'], why: 'On another map.' }],
    };
    expect(withHandPlaces(approved, HAND, data.plans)).toEqual({
      checking: approved.checking,
      'server-hunt': [approved['server-hunt'][0], { map: 'bunker', ...HAND.bunker.quests['server-hunt'][0] }, { map: 'bunker', ...HAND.bunker.quests['server-hunt'][1] }],
    });
    // The places approved by hand are left as they were.
    expect(approved['server-hunt']).toHaveLength(1);
    // A map made by hand that is not in use adds nothing.
    expect(withHandPlaces(approved, HAND, data.plans.filter((p) => !p.hand))).toEqual(approved);
  });
});

describe('uploadOf', () => {
  it('reads the upload stamp of a picture address of the wiki, and none where there is none', () => {
    expect(uploadOf('https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images/7/75/End_of_the_Line_Ingame_Map.png/revision/latest?cb=20261226211740')).toBe('20261226211740');
    expect(uploadOf('https://static.wikia.nocookie.net/x/images/7/75/A.png/revision/latest/scale-to-width-down/320?cb=20261227174200&path-prefix=en')).toBe('20261227174200');
    expect(uploadOf('https://static.wikia.nocookie.net/x/images/7/75/A.png/revision/latest')).toBe('');
  });
});

describe('handWarnings', () => {
  it('says nothing while the map made by hand is in use', async () => {
    expect(handWarnings(HAND, build(await bunkerWiki()))).toEqual([]);
  });

  it('warns that the wiki has an interactive map now, so the one made by hand is no longer used', async () => {
    const wiki = await bunkerWiki();
    const hand: HandMaps = { customs: { ...HAND.bunker, picture: 're3mrCustoms2.jpg' } };
    expect(handWarnings(hand, build(wiki, hand))).toEqual([
      [
        'Maps made by hand no longer used',
        expect.stringMatching(/^customs: the wiki has an interactive map of it now, so the map made by hand from re3mrCustoms2\.jpg and its 2 places are left out\. .*scripts\/data\/hand-maps\.json/),
      ],
    ]);
  });

  it('warns that the picture was replaced or is gone, so the map is not shown until it is made again', async () => {
    const data = build(await bunkerWiki('20270105101500'));
    expect(handWarnings(HAND, data)).toEqual([
      [
        'Maps made by hand left out',
        expect.stringMatching(/^bunker: the wiki no longer shows Bunker Ingame Map\.png as uploaded at 20261226211740 on the location's page.*its 2 places are not shown/),
      ],
    ]);
  });
});

describe('the maps made by hand (scripts/data/hand-maps.json)', () => {
  it('has End of the Line: every place inside the picture, with a name, objectives and a reason, and none within reach of another of its quest', async () => {
    const file = JSON.parse(await readFile(new URL('./hand-maps.json', import.meta.url), 'utf8')) as { maps: HandMaps };
    const map = file.maps['end-of-the-line'];
    expect(map).toMatchObject({ picture: 'End of the Line Ingame Map.png', uploaded: '20261226211740', width: 2048, height: 2048 });
    expect(map.made).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Object.keys(map.quests).sort()).toEqual(['risk-management', 'the-guiding-hand-price-of-scientific-discovery']);
    for (const [quest, places] of Object.entries(map.quests)) {
      for (const place of places) {
        const name = `${quest}: ${place.title}`;
        expect(place.x - place.r, name).toBeGreaterThanOrEqual(0);
        expect(place.y - place.r, name).toBeGreaterThanOrEqual(0);
        expect(place.x + place.r, name).toBeLessThanOrEqual(map.width);
        expect(place.y + place.r, name).toBeLessThanOrEqual(map.height);
        expect(place.r, name).toBeGreaterThan(0);
        expect(place.title.trim(), name).not.toBe('');
        expect(place.why.trim(), name).not.toBe('');
        expect(place.objectives.length, name).toBeGreaterThan(0);
        // A place within another's reach would be read as that place's pin, and take its objectives.
        for (const other of places) {
          if (other !== place) expect(Math.hypot(other.x - place.x, other.y - place.y), `${name} and ${other.title}`).toBeGreaterThan(Math.max(NEAR, place.r, other.r));
        }
      }
    }
  });
});
