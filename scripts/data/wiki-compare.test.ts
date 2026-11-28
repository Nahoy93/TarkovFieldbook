import { describe, expect, it } from 'vitest';
import type { GameMap } from '../../src/data/types.ts';
import { makeLevel, makeStation, item } from '../../src/domain/testing.ts';
import { compareLocation, compareStation, dayValue, parseDuration, parseHideout, parseLocation, sameName } from './wiki-compare.ts';

const page = (title: string, text: string) => ({ title, text, categories: ['Locations'] });

describe('sameName', () => {
  it('ignores case, punctuation, plural s and shortened words', () => {
    expect(sameName("Smuggler's Boat", "Smugglers' Boat")).toBe(true);
    expect(sameName('Black Div.', 'Black Division')).toBe(true);
    expect(sameName('Black Div. Guard', 'Black Division')).toBe(true);
    expect(sameName('Cultist Priest', 'Cultists')).toBe(true);
    expect(sameName('Railroad to Reserve', 'Railroad to Tarkov')).toBe(false);
    expect(sameName('ZB-1011', 'ZB-1012')).toBe(false);
    expect(sameName('ZB-101', 'ZB-1011')).toBe(false);
    expect(sameName('Gate 0', 'Gate 3')).toBe(false);
  });

  it('reads the day value of day-and-night fields', () => {
    expect(dayValue('Day: 20 minutes<br/>Night: 25 minutes')).toBe('20 minutes');
    expect(dayValue('Day: 5-6 Night: 5-6')).toBe('5-6');
    expect(dayValue('35 minutes')).toBe('35 minutes');
  });
});

const customs = page(
  'Customs',
  `{{Seasonal change|[[Black Division]] operatives roam through the map.}}
{{Infobox location
|enemies            =[[Scavs]], [[Reshala]], [[Cultists]]
|players            =10-12
|duration           =Day: 35 minutes<br/>Night: 40 minutes
}}
==Bosses==
{| class="wikitable sortable"
!Name
!Image
!Location
!Notable equipment
!Followers
|-
|[[Kaban]]
![[File:Kaban Portrait.png|frameless|140px|link=Kaban]]
|At the car dealership
|[[PKM]]
|2 personal bodyguards Gus and Basmach<br/>4 guards
|-
|[[Kollontay]]
![[File:Kollontay Portrait.png|140px]]
|At the mall
|[[PR-Taran police baton]]
|4 guards
|}
==Extractions==
{| class="wikitable sortable stickyheader"
!Extraction
!Name
!Faction
|-
![[File:Crossroads.png|240px]]
! style="text-align: left;" |Crossroads
|All
|-
![[File:Shack.png|240px]]
! style="text-align: left;" |Smugglers' Tunnel<br/>Note: This extraction does currently not work.
|Scav
|-
! style="text-align: left;" |ZB-1011
|PMC
|}
==Transits==
{| class="wikitable"
!Transit
!Name
|-
![[File:T.png|240px]]
! style="text-align: left;" |Transit to Factory
|}`,
);

const map = (extra: Partial<GameMap> = {}): GameMap => ({
  id: 'customs',
  name: 'Customs',
  raidDuration: 35,
  players: '10-12',
  accessKeys: [],
  bosses: [{ name: 'Kaban', chance: 1, locations: [], escorts: ['Kaban Guard', 'Gus', 'Basmach'] }],
  extracts: [
    { name: 'Crossroads', faction: 'pmc' },
    { name: 'Crossroads', faction: 'scav' },
    { name: 'ZB-1011', faction: 'pmc' },
    { name: 'Old Road Gate', faction: 'scav' },
  ],
  transits: [{ name: 'Transit to Factory', toMapId: 'factory' }],
  locks: [],
  switches: [],
  hazards: [],
  btrStops: [],
  stashes: [],
  ...extra,
});

describe('locations', () => {
  it('reads the infobox and the bosses, extracts and transits tables', () => {
    expect(parseLocation(customs)).toEqual({
      title: 'Customs',
      duration: 35,
      players: '10-12',
      enemies: ['Scavs', 'Reshala', 'Cultists'],
      bosses: ['Kaban', 'Kollontay'],
      followers: ['2 personal bodyguards Gus and Basmach, 4 guards', '4 guards'],
      extracts: [
        { name: 'Crossroads', faction: 'all' },
        { name: "Smugglers' Tunnel", faction: 'scav' },
        { name: 'ZB-1011', faction: 'pmc' },
      ],
      transits: ['Transit to Factory'],
      seasonal: ['Black Division operatives roam through the map.'],
    });
  });

  it('lists what only one source has; named followers count, guards do not', () => {
    expect(compareLocation(map(), parseLocation(customs))).toEqual([
      { field: 'extractsScav', wiki: "Smugglers' Tunnel", tarkovDev: 'Old Road Gate' },
      { field: 'bosses', wiki: 'Kollontay', tarkovDev: '–' },
    ]);
    expect(compareLocation(map({ raidDuration: 40, players: '8-10' }), parseLocation(customs)).slice(0, 2)).toEqual([
      { field: 'duration', wiki: '35 min', tarkovDev: '40 min' },
      { field: 'players', wiki: '10-12', tarkovDev: '8-10' },
    ]);
  });

  it('does not compare player counts it cannot read as one range', () => {
    const groundZero = parseLocation(page('Ground Zero', '{{Infobox location\n|players=Level <21: 9-10 Level 21+: 9-12\n}}'));
    expect(compareLocation(map({ players: '9-10', extracts: [], bosses: [], transits: [] }), groundZero)).toEqual([]);
    const icebreaker = parseLocation(page('Icebreaker', '{{Infobox location\n|players=1-3 (only from own group)\n}}'));
    expect(compareLocation(map({ players: '1-3', extracts: [], bosses: [], transits: [] }), icebreaker)).toEqual([]);
  });
});

const hideoutPage = {
  title: 'Hideout',
  categories: [],
  text: `==Modules==
{{Seasonal change|no items required for module upgrades need to be found in raid.}}
{| class="wikitable"
! colspan=4 | Generator<br/><font color="red">Note:</font> needs fuel
|-
!Level
!Requirements
!Function
!Construction Time
|-
!1
|
* 25,000 [[Roubles]]
* 2 [[Spark plug]] found [[Found in raid|<font color="red">in raid</font>]]
* Level 1 [[Hideout#Modules|Vents]]
* [[Mechanic]] LL2
* [[Endurance|Endurance skill]] level 1
|
* Powers the hideout
| 1 hour 30 minutes
|-
!2
|
* Owning "The Unheard" game edition
Or
* 1 [[Toolset]]
* Optional Task:
* 1 [[Fleece fabric]]
| Instant
|}
{| class="wikitable"
! colspan=4 | Lavatory
|-
!1
|
* 1 [[Toilet paper]]
* Wait ~30 minutes after construction
| 45 min
|}`,
};

describe('hideout', () => {
  it('reads each module table: items, stations, trader and skill levels, and the time', () => {
    expect(parseHideout(hideoutPage)).toEqual({
      seasonalNoFoundInRaid: true,
      stations: [
        {
          name: 'Generator',
          levels: [
            {
              level: 1,
              items: [
                { name: 'Roubles', count: 25000, foundInRaid: false },
                { name: 'Spark plug', count: 2, foundInRaid: true },
              ],
              stations: [{ name: 'Vents', level: 1 }],
              levels: [
                { name: 'Mechanic', level: 2 },
                { name: 'Endurance', level: 1 },
              ],
              other: [],
              time: 5400,
            },
            { level: 2, items: [{ name: 'Toolset', count: 1, foundInRaid: false }], stations: [], levels: [], other: [], time: 0 },
          ],
        },
        {
          name: 'Lavatory',
          levels: [
            {
              level: 1,
              items: [{ name: 'Toilet paper', count: 1, foundInRaid: false }],
              stations: [],
              levels: [],
              other: ['Wait ~30 minutes after construction'],
              time: 2700,
            },
          ],
        },
      ],
    });
  });

  it('reads construction times', () => {
    expect(parseDuration('48 hours')).toBe(172_800);
    expect(parseDuration('1 hour 30 minutes')).toBe(5400);
    expect(parseDuration('2 days')).toBe(172_800);
    expect(parseDuration('Instant')).toBe(0);
    expect(parseDuration('?')).toBeUndefined();
  });

  it('compares a station level by level', () => {
    const [generator, lavatory] = parseHideout(hideoutPage).stations;
    const names = {
      station: (id: string) => ({ generator: 'Generator', vents: 'Vents', lavatory: 'Lavatory' })[id] ?? id,
      traders: [{ id: '54cb57776803fa99248b456e', name: 'Mechanic' }],
    };
    const station = makeStation('generator', [
      makeLevel(1, {
        constructionTime: 3600,
        items: [
          { item: item('roubles', 'Roubles'), count: 25000 },
          { item: item('spark', 'Spark plug'), count: 1, foundInRaid: true },
        ],
        stations: [{ stationId: 'vents', level: 1 }],
        traders: [{ traderId: '54cb57776803fa99248b456e', level: 2 }],
        skills: [{ name: 'Endurance', level: 2 }],
      }),
      // Its own previous level is a requirement on tarkov.dev, not on the wiki.
      makeLevel(2, { items: [{ item: item('toolset', 'Toolset'), count: 1 }], stations: [{ stationId: 'generator', level: 1 }] }),
    ]);
    expect(compareStation(station, generator, names)).toEqual([
      {
        level: 1,
        diffs: [
          { field: 'items', wiki: '2× Spark plug (FIR)', tarkovDev: '1× Spark plug (FIR)' },
          { field: 'time', wiki: '1.5 h', tarkovDev: '1 h' },
          { field: 'skills', wiki: 'Endurance 1', tarkovDev: 'Endurance 2' },
        ],
      },
    ]);
    // A line the reader does not know may be a trader or skill requirement, so those are not compared.
    const lav = makeStation('lavatory', [makeLevel(1, { items: [{ item: item('tp', 'Toilet paper'), count: 1 }], skills: [{ name: 'Strength', level: 1 }] })]);
    expect(compareStation(lav, lavatory, names)).toEqual([]);
  });
});
