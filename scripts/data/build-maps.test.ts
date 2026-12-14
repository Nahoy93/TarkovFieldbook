import { describe, expect, it } from 'vitest';
import { addCaches, addCultists, addPositions, buildMapData, CACHE_TEXT, type CultistFile, type GuidePlaces, type MapPositions, markedPins, mentions, namedDoors, namesPlace, questPins } from './build-maps.ts';
import type { MapPlan } from '../../src/data/types.ts';
import { toPicture } from '../../src/map/position.ts';
import { FIXTURE_GUIDE_PLACES, fixtureBundle } from './fixtures.ts';
import { parseQuest } from './wiki-pages.ts';

const TODAY = '2026-11-28';

describe('buildMapData', () => {
  it('builds the interactive maps, the guide pictures and the pins of the sample pages', async () => {
    const data = buildMapData(await fixtureBundle(TODAY, '2026-11-28T04:17:00Z'), 'fixtures');
    expect(data).toMatchObject({ fetchedAt: '2026-11-28T04:17:00Z', source: 'fixtures' });

    // Only Customs has an interactive map among the sample pages.
    expect(data.plans.map((p) => [p.mapId, p.width, p.height, p.wiki])).toEqual([
      ['customs', 4097, 2142, 'https://escapefromtarkov.fandom.com/wiki/Map:Customs'],
    ]);
    const [customs] = data.plans;
    expect(customs.image).toMatch(/\/Customs_Interactive_Map_Base\.png\/revision\/latest$/);
    // Crossroads has a PMC and a Scav marker side by side; the location page says both can use it.
    expect(customs.markers.map((m) => `${m.kind} ${m.title}`)).toEqual([
      'exit ZB-1011',
      'sharedExit Crossroads',
      'scavExit Railroad to Tarkov',
      'transit Transit to Factory',
      'pmcSpawn PMC Spawn',
      'boss Reshala Boss Spawn',
      'locked Tanker Truck',
      'locked Dorm Room 114',
      'key Machinery Key',
      'cache Ground Cache',
      'container Sports Bag',
    ]);
    expect(customs.markers[3]).toEqual({
      kind: 'transit',
      x: 1306,
      y: 1803,
      title: 'Transit to Factory',
      text: 'Only available 1 min after raid start',
      image: expect.stringMatching(/\/CustomsTransitToFactory\.png\/revision\/latest$/),
    });

    expect(data.pictures).toEqual({
      checking: [
        { url: expect.stringMatching(/\/Checking_Map\.png\/revision\/latest$/), caption: 'Truck location marked on map' },
        { url: expect.stringMatching(/\/Bronze_pocket_watch_location\.png\/revision\/latest$/), caption: 'The watch in the locked truck' },
      ],
    });
    // Checking needs the Machinery key, which opens the tanker truck.
    expect(data.pins).toEqual({
      checking: [{ mapId: 'customs', x: 2296, y: 1083, reason: 'door', title: 'Tanker Truck', text: 'Requires: Machinery key' }],
    });
  });

  it('adds the places the guide pictures mark', async () => {
    const data = buildMapData(await fixtureBundle(TODAY), 'fixtures', FIXTURE_GUIDE_PLACES);
    expect(data.pins.checking.map((p) => [p.reason, p.x, p.y, p.r, p.title])).toEqual([
      ['door', 2296, 1083, undefined, 'Tanker Truck'],
      ['marked', 1180, 1610, 90, 'Truck location marked on map'],
    ]);
    expect(data.pins.checking[1].image).toMatch(/\/Checking_Map\.png\/revision\/latest$/);
  });

  it('links the places approved by hand and adds those no pin is at', async () => {
    const watch = 'Find the Bronze pocket watch on Customs';
    const data = buildMapData(await fixtureBundle(TODAY), 'fixtures', FIXTURE_GUIDE_PLACES, {}, undefined, {
      checking: [
        // The key's door is where the watch is: the words cannot say so.
        { map: 'customs', x: 2290, y: 1090, objectives: [watch], why: 'The watch is in the tanker truck.' },
        { map: 'customs', x: 3000, y: 900, r: 50, objectives: [watch], title: 'The other truck', picture: 'Checking_Map.png', why: 'The guide picture marks it.' },
        { map: 'customs', x: 10, y: 10, objectives: ['An objective the wiki no longer has'], why: 'Gone.' },
      ],
    });
    expect(data.pins.checking.map((p) => [p.reason, p.x, p.y, p.r, p.title, p.objective])).toEqual([
      ['door', 2296, 1083, undefined, 'Tanker Truck', 0],
      ['marked', 1180, 1610, 90, 'Truck location marked on map', undefined],
      ['marked', 3000, 900, 50, 'The other truck', 0],
    ]);
    expect(data.pins.checking[2].image).toMatch(/\/Checking_Map\.png\/revision\/latest$/);
  });
});

describe('addCaches', () => {
  const plan = (mapId: string, markers: MapPlan['markers'] = []): MapPlan => ({ mapId, image: 'x', width: 10, height: 10, wiki: 'w', markers });

  it('adds the caches another map of the wiki shows to a map whose interactive map marks none', () => {
    const plans = [
      plan('interchange'),
      plan('reserve'),
      plan('customs', [{ kind: 'cache', x: 1, y: 2, title: 'Ground Cache' }]),
      plan('woods'),
    ];
    addCaches(plans, { interchange: { places: [[440.4, 1285]] }, reserve: { places: [] }, customs: { places: [[5, 5]] } });
    expect(plans[0].markers).toEqual([{ kind: 'cache', x: 440, y: 1285, title: 'Cache', text: CACHE_TEXT }]);
    expect(plans[0].cachesUnmarked).toBeUndefined();
    // Reserve has caches per the wiki, marked nowhere.
    expect(plans[1]).toMatchObject({ markers: [], cachesUnmarked: true });
    // The interactive map's own caches win.
    expect(plans[2].markers).toHaveLength(1);
    expect(plans[3]).toEqual(plan('woods'));
  });

  it('has the caches of Interchange, and Reserve as marked nowhere', async () => {
    const { readFile } = await import('node:fs/promises');
    const file = JSON.parse(await readFile(new URL('./cache-places.json', import.meta.url), 'utf8'));
    expect(file.maps.interchange.places.length).toBe(88);
    expect(file.maps.reserve.places).toEqual([]);
  });
});

describe('addPositions', () => {
  const base = 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images';
  const plan = (mapId: string, image: string, width = 4097, height = 2142): MapPlan => ({ mapId, image: `${base}/${image}/revision/latest`, width, height, wiki: 'w', markers: [] });
  const move = { flip: true, a: 3.9, b: 0.01, tx: 2677, ty: 1072, error: 8 };

  it('gives a map its position transform only for the picture it was made for', () => {
    const positions: MapPositions = {
      customs: { ...move, picture: 'Customs Interactive Map Base.png', width: 4097, height: 2142 },
      woods: { ...move, picture: 'Woods Interactive Map Base.png', width: 4097, height: 2142 },
      shoreline: { ...move, picture: 'Shoreline Interactive Map Base.png', width: 4097, height: 2142 },
    };
    const plans = [
      plan('customs', 'a/a4/Customs_Interactive_Map_Base.png'),
      // A new picture, or the same one at another size: the transform no longer fits.
      plan('woods', 'b/b1/Woods_Interactive_Map_Base_v2.png'),
      plan('shoreline', 'c/c3/Shoreline_Interactive_Map_Base.png', 8194, 4284),
      plan('factory', 'd/d0/Factory_Interactive_Map_Base.jpg'),
    ];
    expect(addPositions(plans, positions)).toEqual(['woods', 'shoreline']);
    expect(plans.map((p) => p.position)).toEqual([move, undefined, undefined, undefined]);
  });

  it('puts two extracts of Customs where the wiki marks them', async () => {
    const { readFile } = await import('node:fs/promises');
    const file = JSON.parse(await readFile(new URL('./map-positions.json', import.meta.url), 'utf8')) as { maps: MapPositions };
    expect(Object.keys(file.maps).sort()).toEqual(['customs', 'factory', 'ground-zero', 'interchange', 'lighthouse', 'reserve', 'shoreline', 'streets-of-tarkov', 'the-lab', 'woods']);
    // tarkov.dev's positions in the game (x, z) and the wiki's markers (pixels on the picture).
    const customs = file.maps.customs;
    const metres = (game: [number, number], marker: [number, number]) => {
      const [x, y] = toPicture(customs, ...game);
      return Math.hypot(x - marker[0], y - marker[1]) / Math.hypot(customs.a, customs.b);
    };
    expect(metres([310.71, -174.95], [1455, 378])).toBeLessThan(10); // Old Gas Station
    expect(metres([-336.33, -86.39], [3975, 742])).toBeLessThan(10); // Crossroads
  });
});

describe('addCultists', () => {
  const base = 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images';
  const plan = (mapId: string, image: string, width = 4097, height = 2142): MapPlan => ({ mapId, image: `${base}/${image}/revision/latest`, width, height, wiki: 'w', markers: [] });
  const area = { x: 1700.4, y: 869.6, r: 300, title: 'Construction area' };
  const file: CultistFile = {
    when: 'Cultists appear between 22:00 and 7:00.',
    maps: {
      customs: { text: 'A priest with 4 warriors.', picture: 'Customs Interactive Map Base.png', width: 4097, height: 2142, from: `${base}/8/8b/CustomsCultistMap.png/revision/latest`, areas: [area] },
      woods: { text: 'At the village.', picture: 'Woods Interactive Map Base.png', width: 6994, height: 6843, areas: [area] },
      factory: { text: 'Everywhere.', areas: [] },
    },
  };

  it('gives a map where its cultists appear, and the circles only on the picture they were placed on', () => {
    const plans = [
      plan('customs', 'a/a4/Customs_Interactive_Map_Base.png'),
      // A new picture: the circles no longer fit, the text still does.
      plan('woods', 'b/b1/Woods_Interactive_Map_Base_v2.png', 6994, 6843),
      // No circles: anywhere on the map, whatever its picture.
      plan('factory', 'd/d0/Factory_Interactive_Map_Base.jpg', 13440, 6656),
      plan('lighthouse', 'e/e1/Lighthouse_Interactive_Map_Base.png'),
    ];
    expect(addCultists(plans, file)).toEqual(['woods']);
    expect(plans.map((p) => p.cultists)).toEqual([
      {
        text: 'A priest with 4 warriors.',
        when: 'Cultists appear between 22:00 and 7:00.',
        areas: [{ x: 1700, y: 870, r: 300, title: 'Construction area' }],
        picture: `${base}/8/8b/CustomsCultistMap.png/revision/latest`,
      },
      { text: 'At the village.', when: 'Cultists appear between 22:00 and 7:00.', areas: [] },
      { text: 'Everywhere.', when: 'Cultists appear between 22:00 and 7:00.', areas: [] },
      undefined,
    ]);
  });

  it('has circles inside their maps, around the wiki\'s cultist markers', async () => {
    const { readFile } = await import('node:fs/promises');
    const cultists = JSON.parse(await readFile(new URL('./cultist-areas.json', import.meta.url), 'utf8')) as CultistFile;
    expect(Object.keys(cultists.maps).sort()).toEqual(['customs', 'factory', 'ground-zero', 'shoreline', 'woods']);
    for (const [mapId, c] of Object.entries(cultists.maps)) {
      expect(c.text, mapId).toMatch(/^[A-Z].+\.$/);
      for (const a of c.areas) {
        expect(a.title, mapId).toBeTruthy();
        expect(a.r, mapId).toBeGreaterThan(0);
        expect(a.x > 0 && a.x < c.width! && a.y > 0 && a.y < c.height!, `${mapId} ${a.title}`).toBe(true);
      }
      if (c.areas.length) expect([c.picture, c.from], mapId).not.toContain(undefined);
    }
    // The wiki's cultist markers (12 Dec 2026) each lie in a circle.
    const markers: [string, number, number][] = [
      ['customs', 1699, 717],
      ['customs', 2258, 557],
      ['woods', 3611, 1138],
      ['woods', 1827, 4067],
      ['woods', 3943, 1616],
      ['shoreline', 1278, 1561],
      ['shoreline', 2419, 2240],
      ['shoreline', 2905, 2240],
    ];
    for (const [mapId, x, y] of markers) {
      expect(cultists.maps[mapId].areas.some((a) => Math.hypot(a.x - x, a.y - y) <= a.r), `${mapId} ${x}, ${y}`).toBe(true);
    }
  });
});

describe('markedPins', () => {
  const guide: GuidePlaces = {
    'truck map.png': { map: 'customs', places: [[100, 200, 40], [900, 900, 120]] },
    'woods map.png': { map: 'woods', places: [[5, 5, 10]] },
  };
  const picture = (file: string, caption?: string) => ({ file, url: `https://img.example/${file}`, ...(caption ? { caption } : {}) });
  const customs = new Set(['customs']);

  it('pins the places a guide picture marks, on the maps there are', () => {
    expect(markedPins([picture('File:Truck_map.png', 'The truck'), picture('Woods map.png'), picture('Other.png')], guide, customs, [])).toEqual([
      { mapId: 'customs', x: 100, y: 200, r: 40, reason: 'marked', title: 'The truck (1/2)', image: 'https://img.example/File:Truck_map.png' },
      { mapId: 'customs', x: 900, y: 900, r: 120, reason: 'marked', title: 'The truck (2/2)', image: 'https://img.example/File:Truck_map.png' },
    ]);
  });

  it('shows a place once', () => {
    // A pin the markers gave is near the first place, and the second picture marks the same places again.
    const known = [{ mapId: 'customs', x: 130, y: 240, reason: 'door' as const, title: 'Tanker Truck' }];
    expect(markedPins([picture('Truck map.png'), picture('Truck_map.png')], guide, customs, known).map((p) => [p.x, p.y, p.title])).toEqual([
      [900, 900, 'Marked in the guide picture'],
    ]);
  });
});

describe('questPins', () => {
  // Marker links are title keys, as `title` makes them.
  const marker = (kind: string, title: string, links: string[] = [], mapId = 'customs', x = 10, y = 20) =>
    ({ mapId, kind, x, y, title, links: links.map((l) => l.toLowerCase()) }) as Parameters<typeof questPins>[1][number];
  const markers = [
    marker('locked', 'Dorm Room 314', ['Dorm room 314 marked key'], 'customs', 1, 1),
    marker('key', 'Dorm Room 314 Marked Key', ['Dorm room 314 marked key'], 'customs', 2, 2),
    marker('boss', 'Reshala Boss Spawn', ['Reshala'], 'customs', 3, 3),
    marker('exit', 'ZB-1011', [], 'customs', 4, 4),
    marker('switch', 'ZB-013 power lever', [], 'customs', 5, 5),
    marker('loot', 'Secure Folder 0031', [], 'customs', 6, 6),
    marker('locked', 'Dorm Room 314', ['Dorm room 314 marked key'], 'woods', 7, 7),
    marker('exit', 'Outskirts', [], 'woods', 8, 8),
    // One key that opens three doors.
    marker('locked', 'Medical Tent Emergency Exit', ['Factory emergency exit key'], 'customs', 9, 9),
    marker('locked', 'Cellars Entrance', ['Factory emergency exit key'], 'customs', 10, 10),
    marker('locked', 'Locked Room', ['Factory emergency exit key'], 'customs', 11, 11),
    marker('transit', 'Transit to Woods', [], 'customs', 12, 12),
    marker('raider', 'Scav Raiders Spawn', ['Scav Raiders'], 'customs', 13, 13),
    marker('sniper', 'Sniper Scav Spawn', [], 'customs', 14, 14),
  ];
  const mapIdOf = (name: string) => ({ customs: 'customs', woods: 'woods' })[name.toLowerCase()];
  const isKey = (name: string) => /\bkey\b/i.test(name);
  const pins = (objectives: string, items = '') =>
    questPins(
      parseQuest({
        title: 'Sample',
        categories: ['Quests'],
        text: `{{Infobox quest\n|given by=[[Prapor]]\n|location=[[Customs]]\n}}\n==Objectives==\n${objectives}\n${items}`,
      }),
      markers,
      (name) => name.toLowerCase(),
      mapIdOf,
      isKey,
    ).map((p) => `${p.objective ?? '-'} ${p.reason} ${p.mapId} ${p.title}`);

  it('places the doors keys open, where keys lie, bosses, extracts, switches and items the objectives name', () => {
    expect(pins('* Gain access to [[Dorm room 314 marked key|the room]]\n* Locate and obtain the [[Dorm room 314 marked key]]')).toEqual([
      '0 door customs Dorm Room 314',
      '1 key customs Dorm Room 314 Marked Key',
    ]);
    // A key to hand over is where it lies too, not at its door.
    expect(pins('* Hand over the [[Dorm room 314 marked key|item]] to [[Prapor]]')).toEqual(['0 key customs Dorm Room 314 Marked Key']);
    expect(pins('* Locate and neutralize [[Reshala]]\n* Eliminate [[Scavs]]')).toEqual(['0 boss customs Reshala Boss Spawn']);
    expect(pins('* Survive and extract from [[Customs]] through ZB-1011\n* Turn on the ZB-013 power lever\n* Obtain [[Secure Folder 0031]]')).toEqual([
      '0 extract customs ZB-1011',
      '1 switch customs ZB-013 power lever',
      '2 item customs Secure Folder 0031',
    ]);
    // An objective that names another map is on that map.
    expect(pins('* Survive and extract from [[Woods]] through Outskirts\n* Survive and extract through Outskirts')).toEqual(['0 extract woods Outskirts']);
  });

  // A "Related Quest Items" table that needs a key.
  const table = (key: string, notes = '') =>
    `==Guide==\n{|class="wikitable"\n! colspan="6" |Related Quest Items\n|-\n!Icon\n!Item name\n!Amount\n!Requirement\n!Notes\n|-\n|[[File:Key.png]]\n|[[${key}]]\n|1\n|Required\n|${notes}\n|}`;

  it('places the doors of the keys the quest needs, once', () => {
    expect(pins('* Find the stash', table('Dorm room 314 marked key'))).toEqual(['- door customs Dorm Room 314']);
    expect(pins('* Gain access to [[Dorm room 314 marked key|the room]]', table('Dorm room 314 marked key'))).toEqual(['0 door customs Dorm Room 314']);
  });

  it('places only the doors of a key that the objective or the item table names', () => {
    const access = '* Gain access to the [[Factory emergency exit key|locked room]] in the office hallway on the third floor';
    expect(pins(access)).toEqual(['0 door customs Locked Room']);
    // The objective names no door, the table's notes do; the table's key is the objective's.
    const worker = 'Unlocks the door to the "Med Tent Gate" extraction where the dead worker is located.';
    expect(pins('* Take the dead worker\'s blood sample', table('Factory emergency exit key', worker))).toEqual([
      '- door customs Medical Tent Emergency Exit',
    ]);
    expect(pins('* Check the [[Factory emergency exit key|room]]', table('Factory emergency exit key', worker))).toEqual([
      '0 door customs Medical Tent Emergency Exit',
    ]);
    // Nothing names one but the key's own name: all of them.
    expect(pins('* Use the [[Factory emergency exit key]]')).toEqual([
      '0 door customs Medical Tent Emergency Exit',
      '0 door customs Cellars Entrance',
      '0 door customs Locked Room',
    ]);
  });

  it('places a key that leads to the thing to find at its door, not where the key lies', () => {
    expect(pins('* Locate and obtain the [[Secure Folder 0031|folder]] in [[Dorm room 314 marked key|room 314]] on [[Customs]]')).toEqual([
      '0 item customs Secure Folder 0031',
      '0 door customs Dorm Room 314',
    ]);
  });

  it('places the doors the objectives name as where to go', () => {
    expect(pins('* Gain access to dorm room 314 on [[Customs]]')).toEqual(['0 door customs Dorm Room 314']);
    // The door's name in the key's name is no place to go.
    expect(pins('* Obtain the [[Dorm room 314 marked key]]')).toEqual(['0 key customs Dorm Room 314 Marked Key']);
    expect(namesPlace('Stash the drive in the server room near the weapon testing area in The Lab', 'Server Room')).toBe(true);
    expect(namesPlace('Stash the drive in the server room near the weapon testing area in The Lab', 'Weapon Testing Area')).toBe(false);
    expect(namesPlace('Locate the third pharmacy at Cardinal apartment complex on Streets', 'Cardinal Apartment')).toBe(false);
  });

  it('places the transits the objectives use', () => {
    expect(pins('* Use the transit from [[Customs]] to [[Woods]]')).toEqual(['0 transit customs Transit to Woods']);
    expect(pins('* Mark the transit to Woods on [[Customs]]')).toEqual(['0 transit customs Transit to Woods']);
    expect(pins('* Plant a camera at the Woods transit')).toEqual(['0 transit customs Transit to Woods']);
    // The way back starts on Woods, which has no such marker.
    expect(pins('* Use the transit from [[Woods]] to [[Customs]]')).toEqual([]);
  });

  it('places where the enemies to eliminate spawn, on the maps the objective names', () => {
    expect(pins('* Eliminate 5 [[Scav Raiders]] on [[Customs]]\n* Eliminate 8 snipers on the rooftops on [[Customs]]')).toEqual([
      '0 enemy customs Scav Raiders Spawn',
      '1 enemy customs Sniper Scav Spawn',
    ]);
    // Raiders are on many maps: an objective without one is no reason to go to the quest's.
    expect(pins('* Eliminate 5 [[Scav Raiders]]')).toEqual([]);
    expect(pins('* You must not kill [[Reshala]] or [[Scav Raiders]] on [[Customs]] while the task is active')).toEqual([]);
  });

  it('tells doors apart by their own words', () => {
    const doors = [{ title: "Human Experiment's Area (Black)" }, { title: "Kruglov's Office (Black)" }, { title: 'Weapon Testing Area' }];
    expect(namedDoors(doors, ['Search the human experiment room in The Lab'])).toEqual([doors[0]]);
    // Words like "room" or "office" alone name no door.
    expect(namedDoors(doors, ['Search the office room'])).toEqual(doors);
    expect(namedDoors(doors, [undefined, 'Search the weapon testing area'])).toEqual([doors[2]]);
  });

  it('matches names as whole words', () => {
    expect(mentions('Survive and extract through ZB-1011', 'ZB-1011')).toBe(true);
    expect(mentions('Survive and extract through ZB-10112', 'ZB-1011')).toBe(false);
    expect(mentions('Go to the old gas station', 'Old Gas Station')).toBe(true);
    expect(mentions('Anything', 'X')).toBe(false);
  });
});
