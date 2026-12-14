import { describe, expect, it } from 'vitest';
import { duration, parseBarters, parseCrafts, tradeItems, unlockOf } from './wiki-trades.ts';

/** A table of the Crafts or Barter trades page: a heading, and a row per craft or trade. */
const table = (heading: string, rows: string[][]) =>
  [
    `===${heading}===`,
    '{| class="wikitable mw-collapsible" style="text-align: center;" sortable" width: auto;"',
    '|+ class="nowrap" |',
    '!style="width:Auto;"|Needed items',
    '!colspan =3 style="width:Auto;"|Module and time',
    '!style="width:Auto;"|Produced items',
    ...rows.flatMap((cells) => ['|-', ...cells.map((c) => `!${c}`)]),
    '|}',
  ].join('\n');

describe('helpers', () => {
  it('reads the items of a cell: icon, page, count, and whether it is a tool the craft gives back', () => {
    expect(
      tradeItems('[[File:Bolts icon.png|link=Bolts]] x2<br/>[[Bolts]]<br/>+<br/>[[File:Screwdriver tool.png|link=Screwdriver]] x1<br/>[[Screwdriver]]'),
    ).toEqual([
      { title: 'Bolts', count: 2, icon: 'Bolts icon.png' },
      { title: 'Screwdriver', count: 1, icon: 'Screwdriver tool.png', tool: true },
    ]);
    // No count is one; a cell without icons names its items by their links.
    expect(tradeItems('[[File:F-1 grenade icon.png|link=F-1 hand grenade]]\n[[F-1 hand grenade]]')).toEqual([
      { title: 'F-1 hand grenade', count: 1, icon: 'F-1 grenade icon.png' },
    ]);
    expect(tradeItems('[[Physical Bitcoin]]')).toEqual([{ title: 'Physical Bitcoin', count: 1 }]);
    // "Medical tools" is an item, not a tool's icon.
    expect(tradeItems('[[File:Medical tools.png|link=Medical tools]] x1')[0].tool).toBeUndefined();
  });

  it('reads craft times', () => {
    expect(duration('3 h 3 min 20 sec')).toBe(11_000);
    expect(duration('2 hours')).toBe(7200);
    expect(duration('45 minutes')).toBe(2700);
    expect(duration('1 d 12 h')).toBe(129_600);
    expect(duration('Bitcoin farm')).toBeUndefined();
    expect(duration('')).toBeUndefined();
  });

  it('reads what unlocks a craft or trade: quests, a story chapter, or the words as they are', () => {
    expect(unlockOf("After completing [[Therapist]]'s task<br/>[[Shortage]]")).toEqual({ quests: ['Shortage'], status: 'complete' });
    expect(unlockOf('After accepting his task<br/>[[Gunsmith - Part 1]] or [[Gunsmith - Part 2]]')).toEqual({
      quests: ['Gunsmith - Part 1', 'Gunsmith - Part 2'],
      status: 'active',
    });
    expect(unlockOf('After reaching the story chapter [[The Labyrinth (story chapter)|The Labyrinth]]')).toEqual({ chapter: 'The Labyrinth' });
    expect(unlockOf('After unlocking it in [[Season 1: KORD BREACH]]')).toEqual({ note: 'After unlocking it in Season 1: KORD BREACH' });
    expect(unlockOf('<br/>')).toBeUndefined();
  });
});

describe('parseCrafts', () => {
  const text = [
    "'''Crafts''' are made in the hideout.",
    '==List of crafts==',
    table('Workbench', [
      [
        '[[File:Spark plug icon.png|link=Spark plug]] x2<br/>[[Spark plug]]',
        '<big>→</big>',
        '<big>[[Hideout#Modules|Workbench level 1]]</big><br/>45 minutes',
        '<big>→</big>',
        '[[File:Gas analyzer icon.png|link=Gas analyzer]] x1<br/>[[Gas analyzer]]',
      ],
      [
        '[[File:Gas analyzer icon.png|link=Gas analyzer]] x2<br/>[[Gas analyzer]]',
        '<big>→</big>',
        "<big>[[Hideout#Modules|Workbench level 2]]</big><br/>2 hours<hr/>After completing [[Therapist]]'s task<br/>[[Shortage]]<br/><br/>[[File:Generator Portrait.png|Electricity]] required during the entire process",
        '<big>→</big>',
        '[[File:MS2000 Marker icon.png|link=MS2000 Marker]] x3<br/>[[MS2000 Marker]]',
      ],
    ]),
    table('Bitcoin farm', [
      [
        '[[File:Gpu tool.png|link=Graphics card]]',
        '<big>→</big>',
        '<big>[[Hideout#Modules|Bitcoin farm]]</big>',
        '<big>→</big>',
        '[[File:Bitcoin icon.png|link=Physical Bitcoin]]<br/>[[Physical Bitcoin]]',
      ],
    ]),
  ].join('\n\n');

  it("reads every station's crafts: level, time, items, what unlocks it and power", () => {
    expect(parseCrafts(text)).toEqual([
      {
        station: 'Workbench',
        level: 1,
        time: 2700,
        needs: [{ title: 'Spark plug', count: 2, icon: 'Spark plug icon.png' }],
        gives: [{ title: 'Gas analyzer', count: 1, icon: 'Gas analyzer icon.png' }],
      },
      {
        station: 'Workbench',
        level: 2,
        time: 7200,
        needs: [{ title: 'Gas analyzer', count: 2, icon: 'Gas analyzer icon.png' }],
        gives: [{ title: 'MS2000 Marker', count: 3, icon: 'MS2000 Marker icon.png' }],
        unlock: { quests: ['Shortage'], status: 'complete' },
        power: true,
      },
      {
        // The Bitcoin farm has no level or time in the table.
        station: 'Bitcoin farm',
        needs: [{ title: 'Graphics card', count: 1, icon: 'Gpu tool.png', tool: true }],
        gives: [{ title: 'Physical Bitcoin', count: 1, icon: 'Bitcoin icon.png' }],
      },
    ]);
  });

  it('skips rows that are no crafts', () => {
    expect(parseCrafts(table('Workbench', [['Needed items', 'Module and time', 'Produced items']]))).toEqual([]);
    expect(parseCrafts('No tables here.')).toEqual([]);
  });
});

describe('parseBarters', () => {
  it("reads every trader's trades: loyalty level, items and the quest that unlocks it", () => {
    const text = [
      '==List of Trades==',
      table('Therapist', [
        [
          '[[File:Salewa icon.png|link=Salewa first aid kit]] x1<br/>[[Salewa first aid kit]]',
          '<big>→</big>',
          '[[File:Therapist 2 icon.png|link=Therapist]]<br/>[[Therapist|Therapist LL2]]<br/>After completing her task<br/>[[Shortage]]',
          '<big>→</big>',
          '[[File:Gas analyzer icon.png|link=Gas analyzer]]\n[[Gas analyzer]]',
        ],
        [
          '[[File:Bolts icon.png|link=Bolts]] x4<br/>[[Bolts]]',
          '<big>→</big>',
          '[[File:Therapist 1 icon.png|link=Therapist]]<br/>[[Therapist|Therapist LL1]]',
          '<big>→</big>',
          '[[File:Aramid icon.png|link=Aramid fiber fabric]]\n[[Aramid fiber fabric]]',
        ],
      ]),
    ].join('\n');
    expect(parseBarters(text)).toEqual([
      {
        trader: 'Therapist',
        level: 2,
        needs: [{ title: 'Salewa first aid kit', count: 1, icon: 'Salewa icon.png' }],
        gives: [{ title: 'Gas analyzer', count: 1, icon: 'Gas analyzer icon.png' }],
        unlock: { quests: ['Shortage'], status: 'complete' },
      },
      {
        trader: 'Therapist',
        level: 1,
        needs: [{ title: 'Bolts', count: 4, icon: 'Bolts icon.png' }],
        gives: [{ title: 'Aramid fiber fabric', count: 1, icon: 'Aramid icon.png' }],
      },
    ]);
  });
});
