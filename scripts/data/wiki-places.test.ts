import { describe, expect, it } from 'vitest';
import {
  fileName,
  filesIn,
  foundIn,
  headedRows,
  parseDuration,
  parseHideout,
  markerKind,
  parseInteractiveMap,
  parseItem,
  parseLocation,
  parseTrader,
  sameName,
} from './wiki-places.ts';

const page = (title: string, text: string, categories: string[] = []) => ({ title, text, categories });

describe('helpers', () => {
  it('reads file names, durations and names written slightly differently', () => {
    expect(fileName('[[File:Dorms_V-Ex.png|240px]]')).toBe('Dorms V-Ex.png');
    expect(fileName('PraporFullRes.jpg')).toBe('PraporFullRes.jpg');
    expect(fileName('not a picture')).toBeUndefined();
    expect(filesIn('[[File:FS.png|link=]] and [[Image:Map.jpg|800px]] [[File:FS.png]]')).toEqual(['FS.png', 'Map.jpg']);

    expect(parseDuration('1 hour 30 minutes')).toBe(5400);
    expect(parseDuration('45 min')).toBe(2700);
    expect(parseDuration('* Instant')).toBe(0);
    expect(parseDuration('soon')).toBeUndefined();

    expect(sameName('Black Div.', 'Black Division')).toBe(true);
    expect(sameName('Intelligence Center', 'Intelligence center')).toBe(true);
    expect(sameName('Lavatory', 'Generator')).toBe(false);

    expect(headedRows([['Title'], ['Name', 'Faction'], ['ZB-1011', 'PMC']], /^name$/i)).toEqual([{ name: 'ZB-1011', faction: 'PMC' }]);
  });
});

describe('parseLocation', () => {
  const customs = page(
    'Customs',
    `{{Seasonal change|[[Black Division]] operatives roam the map.}}
{{Infobox location
|enemies  =[[Scavs]], [[Reshala]]
|players  =10-12
|duration =35 minutes
}}
==Description==
An industrial area next to the factory.

More text that is not the description.

==Usable Keys==
{| class="wikitable sortable"
!Icon
!Key Name
!Used in Quest
|-
![[File:Machinery-key-Icon.png|link=Machinery key]]
|[[Machinery key]]
! style="color: green" |✔
|-
![[File:Key-114-Icon.png|link=Dorm room 114 key]]
|[[Dorm room 114 key]]
!
|}

==Bosses==
{| class="wikitable sortable"
!Name
!Image
!Location
!Notable equipment
!Followers
|-
|[[Reshala]]
![[File:Dealmaker Portrait.png|frameless|140px|link=Reshala]]
|At the dorms area<br/>At the new gas station
|[[Golden TT]]
|2-4 guards
|-
|[[Knight]]
!
|At the Scav base
|
|[[Big Pipe]]<br/>[[Birdeye]]
|}

==Extractions==
{| class="wikitable sortable stickyheader"
!Extraction
!Name
!Faction
!Always available
!Single-Use
!Requirements
!Notes
|-
![[File:Crossroads.png|240px]]
! style="text-align: left;" |Crossroads
|All
|<font color="green">✔</font>
|<font color="red">✘</font>
| -
|
|-
![[File:Dorms V-Ex.png|240px]]
! style="text-align: left;" |Dorms V-Ex
|PMC
|<font color="red">✘</font>
|<font color="green">✔</font>
|[[File:5000 Roubles.png|link=Roubles]] per player
'''Maximum of 4 players'''
|[[File:Dorms V-Ex 2.png|240px]]<br/>The fee depends on your [[Scavs#Scav karma|Scav karma]].
|-
![[File:Shack.png|240px]]
! style="text-align: left;" |Shack
|Scav
|<font color="green">✔</font>
|<font color="red">✘</font>
|Paid with a [[Car battery]] [[File:Car battery icon.png|link=Car battery]]
|
|-
![[File:Smuggler's Boat.png|240px]]
! style="text-align: left;" |Smugglers' Boat
|All
|<font color="green">✔</font>
|<font color="red">✘</font>
|[[File:Note with code word Voron icon.png|link=Note with code word Voron]]
[[Note with code word Voron]]
|Shoot a flare.<br/>Flares:<br/>[[RSP-30 reactive signal cartridge (Green)|Green flare]]<br/>[[26x75mm flare cartridge (Green)|Pistol flare]]
|}

==Transits==
{| class="wikitable"
!Transit
!Name
!Faction
!Requirements
|-
![[File:CustomsTransitToFactory.png|240px]]
! style="text-align: left;" |Transit to Factory
|All
|Only available 1 min after raid start
|}

==Maps==
===Interactive Map===
Click [[File:FS.png|link=]] for fullscreen.
<interactive-map name="Customs"/>

===3D Map===
[[File:re3mrCustoms2.jpg|800px]]

==Gallery==
[[File:Customs Showcase 1.png]]`,
    ['Locations'],
  );

  it('reads the infobox, description, keys, bosses, extracts, transits and map pictures', () => {
    expect(parseLocation(customs)).toEqual({
      title: 'Customs',
      description: 'An industrial area next to the factory.',
      duration: 35,
      players: '10-12',
      enemies: ['Scavs', 'Reshala'],
      bosses: [
        { name: 'Reshala', followers: '2-4 guards', location: 'At the dorms area; At the new gas station' },
        { name: 'Knight', followers: 'Big Pipe, Birdeye', location: 'At the Scav base' },
      ],
      extracts: [
        { name: 'Crossroads', faction: 'all', always: true, singleUse: false, image: 'Crossroads.png' },
        {
          name: 'Dorms V-Ex',
          faction: 'pmc',
          always: false,
          singleUse: true,
          // A money picture reads as its amount; the cell's lines stay apart.
          requirements: '5000 Roubles per player; Maximum of 4 players',
          notes: 'The fee depends on your Scav karma.',
          image: 'Dorms V-Ex.png',
        },
        // An icon next to the item's name adds nothing.
        { name: 'Shack', faction: 'scav', always: true, singleUse: false, requirements: 'Paid with a Car battery', image: 'Shack.png' },
        // An icon and the name on the next line say it once; a line after a colon or full stop runs on.
        {
          name: "Smugglers' Boat",
          faction: 'all',
          always: true,
          singleUse: false,
          requirements: 'Note with code word Voron',
          notes: 'Shoot a flare. Flares: Green flare; Pistol flare',
          image: "Smuggler's Boat.png",
        },
      ],
      transits: [
        {
          name: 'Transit to Factory',
          faction: 'all',
          always: true,
          singleUse: false,
          requirements: 'Only available 1 min after raid start',
          image: 'CustomsTransitToFactory.png',
        },
      ],
      keys: [
        { title: 'Machinery key', icon: 'Machinery-key-Icon.png', quest: true },
        { title: 'Dorm room 114 key', icon: 'Key-114-Icon.png', quest: false },
      ],
      // The interactive map is no picture; the gallery is not a map.
      pictures: [{ title: '3D Map', file: 're3mrCustoms2.jpg' }],
      seasonal: ['Black Division operatives roam the map.'],
    });
  });

  it('takes the day values of a page with day and night', () => {
    const factory = parseLocation(page('Factory', '{{Infobox location\n|players =Day: 5-6 <br/>Night: 5-6\n|duration =Day: 20 minutes<br/>Night: 25 minutes\n}}'));
    expect(factory).toMatchObject({ duration: 20, players: '5-6', extracts: [], bosses: [], pictures: [] });
  });

  it('keeps the lines of a player count apart', () => {
    const groundZero = parseLocation(page('Ground Zero', '{{Infobox location\n|players =Level <21: 9-10<br/>Level 21+: 9-12\n}}'));
    expect(groundZero?.players).toBe('Level <21: 9-10; Level 21+: 9-12');
  });
});

describe('parseHideout', () => {
  const hideout = page(
    'Hideout',
    `==Modules==
{{Seasonal change|no items required for module upgrades need to be found in raid.}}
<ul class="wds-tabs">
<li class="wds-tabs__tab"><div class="wds-tabs__tab-label">[[File:Generator Portrait.png|47x45px|link=]] Generator</div></li>
<li class="wds-tabs__tab"><div class="wds-tabs__tab-label">[[File:Christmas Tree Portrait.png|34x46px|link=]] Christmas Tree</div></li>
</ul>
{| class="wikitable"
! colspan=4 | Generator<br/><font color="red">Note:</font> This module needs fuel in order to run.
|-
!Level
!Requirements
!Function
!Construction Time
|-
!1
|
* 3 [[Spark plug]]
* 25,000 [[Roubles]]
|
* Powers the hideout
| 1 hour
|-
!2
|
* 1 [[Electric motor]] found [[Found in raid|<font color="red">in raid</font>]]
* Level 1 [[Hideout#Modules|Workbench]]
* [[Mechanic]] LL2
* Level 2 [[Character skills#Strength|Strength]]
* Own the Unheard edition
* Optional Task:
* 1 [[Gold skull ring]]
|
* Fuel consumption -10%
| 4 hours
|}
{| class="wikitable"
! colspan=4 | Christmas Tree<br/><font color="red">Note:</font> This module only appears in the Hideout for a limited time during Christmas.
|-
!1
|
* 1 [[Christmas tree ornament (Red)]]
|
|
* Instant
|}`,
  );

  it('reads every module with its picture, levels, requirements and build times', () => {
    expect(parseHideout(hideout)).toEqual({
      seasonalNoFoundInRaid: true,
      stations: [
        {
          name: 'Generator',
          image: 'Generator Portrait.png',
          limited: false,
          levels: [
            {
              level: 1,
              items: [
                { title: 'Spark plug', count: 3, foundInRaid: false },
                { title: 'Roubles', count: 25000, foundInRaid: false },
              ],
              stations: [],
              levels: [],
              other: [],
              time: 3600,
            },
            {
              level: 2,
              items: [{ title: 'Electric motor', count: 1, foundInRaid: true }],
              stations: [{ name: 'Workbench', level: 1 }],
              levels: [
                { name: 'Mechanic', level: 2 },
                { name: 'Strength', level: 2 },
              ],
              // What follows "Optional Task:" is no requirement.
              other: ['Own the Unheard edition'],
              time: 14400,
            },
          ],
        },
        {
          name: 'Christmas Tree',
          image: 'Christmas Tree Portrait.png',
          limited: true,
          levels: [{ level: 1, items: [{ title: 'Christmas tree ornament (Red)', count: 1, foundInRaid: false }], stations: [], levels: [], other: [], time: 0 }],
        },
      ],
    });
  });
});

describe('parseTrader', () => {
  it('reads the picture and the loyalty levels; level 1 needs nothing', () => {
    const prapor = page(
      'Prapor',
      `{{Infobox character
|image      =PraporFullRes.jpg
}}
==Loyalty Level Requirements==
{|class="wikitable"
!Loyalty Lvl
!Required Lvl
!Required Rep
|-
|Lvl 2
|6
|0.70
|-
|Lvl 3
|21
|2.70
|}`,
    );
    expect(parseTrader(prapor)).toEqual({
      title: 'Prapor',
      image: 'PraporFullRes.jpg',
      levels: [{ level: 1 }, { level: 2, playerLevel: 6, reputation: 0.7 }, { level: 3, playerLevel: 21, reputation: 2.7 }],
    });
    // Lightkeeper has no loyalty levels.
    expect(parseTrader(page('Lightkeeper', '{{Infobox character\n|image =LightkeeperInfobox.png\n}}')).levels).toEqual([{ level: 1 }]);
  });

  it('reads the quest that opens a trader, and whether it must be done or only accepted', () => {
    const jaeger = page('Jaeger', "{{Infobox character\n}}\n'''Note: To get access to Jaeger you need to complete the quest [[Introduction]] from [[Mechanic]].'''");
    expect(parseTrader(jaeger).unlock).toEqual({ quest: 'Introduction', status: 'complete' });
    const btr = page('BTR Driver', "{{Infobox character\n}}\n'''Note: To get access to the BTR Driver quests you need to accept the quest [[A Helping Hand]] from [[Mechanic]].'''");
    expect(parseTrader(btr).unlock).toEqual({ quest: 'A Helping Hand', status: 'active' });
    // Prapor opens in a story chapter, which is no quest.
    const prapor = page('Prapor', '{{Infobox character\n}}\n* Prapor is initially locked, and can be unlocked upon progressing through the story chapter [[Tour]].');
    expect(parseTrader(prapor).unlock).toBeUndefined();
  });
});

describe('parseItem', () => {
  it('takes the small picture of an item page, and knows pages that are no items', () => {
    expect(parseItem(page('Salewa first aid kit', '{{Infobox item\n|image =Salewa.png\n|icon =Salewa icon.png\n}}', ['Medkits']))).toEqual({
      title: 'Salewa first aid kit',
      icon: 'Salewa icon.png',
      categories: ['Medkits'],
    });
    expect(parseItem(page('Machinery key', '{{Infobox key\n|image =Key-Type5.png\n|icon =\n}}', ['Keys']))?.icon).toBe('Key-Type5.png');
    expect(parseItem(page('Customs', '{{Infobox location\n|image =Customs.png\n}}'))).toBeNull();
    expect(parseItem(page('Prapor', '{{Infobox character\n|image =Prapor.png\n}}'))).toBeNull();
    expect(parseItem(page('Scavs', 'No infobox here.'))).toBeNull();
  });

  it('reads where an item is found: containers by their pages, other places in words', () => {
    const text = [
      '{{Infobox item\n|icon =Gas analyzer icon.png\n}}',
      '==Location==',
      '*[[Toolbox]]',
      '* In [[PC block]]s',
      '*on the [[Technical supply crate|technical supply crates]].',
      '*[[Reshala]] and his guards',
      '*[[Toolbox]]',
      '==Key Location==',
      '*[[Dorms]]',
    ].join('\n');
    expect(foundIn(text)).toEqual(['Toolbox', 'PC block', 'Technical supply crate', 'Reshala and his guards']);
    expect(parseItem(page('Gas analyzer', text))?.found).toEqual(['Toolbox', 'PC block', 'Technical supply crate', 'Reshala and his guards']);
    expect(foundIn('==Locations==\n*sport bags')).toEqual(['Sport bags']);
    expect(parseItem(page('Salewa', '{{Infobox item\n|icon =S.png\n}}'))?.found).toBeUndefined();
  });
});

describe('parseInteractiveMap', () => {
  it('counts the markers of each kind', () => {
    const map = JSON.stringify({
      mapImage: 'Customs Interactive Map Base.png',
      mapBounds: [
        [0, 0],
        [400, 200],
      ],
      categories: [
        { id: '1', name: 'Locked' },
        { id: '2', name: 'Cache' },
        { id: '3', name: 'Locked' },
      ],
      markers: [
        { categoryId: '1', position: [1, 1] },
        { categoryId: '1', position: [2, 2] },
        { categoryId: '3', position: [3, 3] },
        { categoryId: '2', position: [4, 4] },
        { categoryId: '9', position: [5, 5] },
      ],
    });
    const parsed = parseInteractiveMap(map);
    expect(parsed).toMatchObject({ image: 'Customs Interactive Map Base.png', width: 400, height: 200, counts: { Locked: 3, Cache: 1 } });
    expect(parsed?.markers.map((m) => m.kind)).toEqual(['locked', 'locked', 'locked', 'cache']);
    expect(parseInteractiveMap('{{Not JSON}}')).toBeNull();
  });

  it('reads where each marker is, from the top left corner, and what its popup says', () => {
    const map = JSON.stringify({
      mapImage: 'Customs Interactive Map Base.png',
      coordinateOrder: 'xy',
      mapBounds: [
        [0, 0],
        [4097, 2142],
      ],
      origin: 'bottom-left',
      categories: [
        { id: '1', name: 'PMC', icon: 'File:Interactive map extract icon.png' },
        { id: '4', name: 'PMC', icon: 'File:Interactive map PMC Spawn icon.png' },
        { id: '11', name: 'Locked', icon: 'File:Interactive map locked door icon.png' },
        { id: '12', name: 'Key Spawn', icon: 'File:Interactive map key icon.png' },
      ],
      markers: [
        { categoryId: '1', position: [185, 1588], popup: { title: 'ZB-1011', description: '[[File:ZB-1011.png|center|265px]]' } },
        { categoryId: '4', position: [2713, 586.54], popup: { title: 'PMC Spawn', description: '' } },
        { categoryId: '11', position: [2296, 1059], popup: { title: 'Tanker Truck', description: 'Requires: [[Machinery key]]' } },
        { categoryId: '12', position: [3529, 425], popup: { title: 'Machinery Key', description: '[[Machinery key]]</br>Inside the Yellow Jacket' } },
        { categoryId: '12', position: ['x'], popup: { title: 'Nowhere' } },
      ],
    });
    expect(parseInteractiveMap(map)?.markers).toEqual([
      { kind: 'exit', category: 'PMC', x: 185, y: 554, title: 'ZB-1011', links: [], image: 'ZB-1011.png' },
      { kind: 'pmcSpawn', category: 'PMC', x: 2713, y: 1555.5, title: 'PMC Spawn', links: [] },
      { kind: 'locked', category: 'Locked', x: 2296, y: 1083, title: 'Tanker Truck', text: 'Requires: Machinery key', links: ['Machinery key'] },
      {
        kind: 'key',
        category: 'Key Spawn',
        x: 3529,
        y: 1717,
        title: 'Machinery Key',
        text: 'Machinery key\nInside the Yellow Jacket',
        links: ['Machinery key'],
      },
    ]);
    // Positions from the top, and y before x, when the map says so.
    const yx = JSON.stringify({
      coordinateOrder: 'yx',
      origin: 'top-left',
      mapBounds: [
        [0, 0],
        [200, 400],
      ],
      categories: [{ id: '1', name: 'Cache' }],
      markers: [{ categoryId: '1', position: [20, 300] }],
    });
    expect(parseInteractiveMap(yx)).toMatchObject({ width: 400, height: 200, markers: [{ x: 300, y: 20, title: 'Cache' }] });
  });

  it('tells the kinds of markers apart by category name and icon', () => {
    const kind = (name: string, icon = '') => markerKind(name, `File:Interactive map ${icon}.png`);
    expect(kind('PMC', 'extract icon')).toBe('exit');
    expect(kind('Scav', 'scav extract')).toBe('scavExit');
    expect(kind('Transit', 'pmc extract')).toBe('transit');
    expect(kind('PMC', 'PMC Spawn icon')).toBe('pmcSpawn');
    expect(kind('Scav', 'scav spawn')).toBe('scavSpawn');
    expect(kind('Sniper Scav', 'sniper scav icon')).toBe('sniper');
    expect(kind('Boss', 'boss spawn')).toBe('boss');
    expect(kind('Black Division/Rogue', 'rogue raider icon')).toBe('raider');
    expect(kind('Locked/Item Required', 'locked door icon')).toBe('locked');
    expect(kind('Keycard Spawn', 'keycard icon')).toBe('keycard');
    expect(kind('Key/Gas Torch/Valve Handwheel Spawn', 'key icon')).toBe('key');
    expect(kind('Cache', 'stash icon')).toBe('cache');
    expect(kind('Electrical Panel', 'quest item icon')).toBe('quest');
    expect(kind('Lever/Button', 'lever icon')).toBe('switch');
    expect(kind('Gun Emplacement', 'stationarygun icon')).toBe('gun');
    expect(kind('Dead Scav', 'dead scav icon')).toBe('container');
    expect(kind('Weapon Box', 'weapon box icon')).toBe('container');
  });
});

