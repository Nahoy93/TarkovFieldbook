import { describe, expect, it } from 'vitest';
import {
  bullets,
  looseKey,
  pageUrl,
  parseDate,
  plainText,
  sectionBody,
  sections,
  tables,
  templateCalls,
  templateParams,
  titleFromUrl,
  titleKey,
  wikiLinks,
} from './wikitext.ts';

describe('names and links', () => {
  it('compares titles the way MediaWiki does, and names loosely', () => {
    expect(titleKey(' Shootout_Picnic ')).toBe('shootout picnic');
    expect(looseKey("Smugglers' Boat (Co-op)")).toBe('smugglers boat co op');
    expect(looseKey('Éclair')).toBe('eclair');
  });

  it('reads link targets, without files, categories, other languages or anchors', () => {
    const text = '[[Prapor]], [[Hideout#Modules|Generator]] [[File:A.png|link=B]] [[Category:Quests]] [[ru:Дебют]] [[:Category:X]] [[Prapor]]';
    expect(wikiLinks(text)).toEqual(['Prapor', 'Hideout']);
    expect(wikiLinks(undefined)).toEqual([]);
  });

  it('turns wikitext into plain text', () => {
    expect(plainText("'''[[Mechanic]]''' Rep <font color=\"green\">'''+0.02'''</font>")).toBe('Mechanic Rep +0.02');
    expect(plainText('[[Dorm overseer key|old champion\'s room]] on [[Customs]]')).toBe("old champion's room on Customs");
    expect(plainText('a {{nested|{{inner}}|x}} b<br/>c<ref>note</ref> <!-- hidden -->&nbsp;d [[File:X.png|40px]]')).toBe('a b c d');
  });

  it('builds and reads page addresses', () => {
    const url = pageUrl('https://wiki.test', "What's in the Bag?", 'Seasonal (mode)');
    expect(url).toBe("https://wiki.test/wiki/What's_in_the_Bag%3F#Seasonal_(mode)");
    expect(titleFromUrl(url)).toBe("What's in the Bag?");
    expect(titleFromUrl('https://wiki.test/wiki/Sanitary_Standards_-_Part_1')).toBe('Sanitary Standards - Part 1');
    expect(titleFromUrl('https://tarkov.dev/task/debut')).toBeUndefined();
    expect(titleFromUrl(undefined)).toBeUndefined();
  });

  it('reads dates in both orders', () => {
    expect(parseDate('20 November 2026')).toBe('2026-11-20');
    expect(parseDate('started on August 3, 2026')).toBe('2026-08-03');
    expect(parseDate('Smarch 3, 2026')).toBeUndefined();
    expect(parseDate('soon')).toBeUndefined();
  });
});

describe('templates', () => {
  const page = `{{Historical content}}
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Customs]], [[Factory]]
|previous        =[[A|label]]<br/>or<br/>[[B]]
|note            ={{Tooltip|x=1|y}} and [[Link|with = sign]]
}}
{{Seasonal change|this quest follows directly after [[X]] without completing [[Y]].}}
{{seasonal_change|second}}`;

  it('reads named parameters, keeping links and nested templates whole', () => {
    expect(templateParams(page, 'Infobox quest')).toEqual({
      'given by': '[[Prapor]]',
      location: '[[Customs]], [[Factory]]',
      previous: '[[A|label]]<br/>or<br/>[[B]]',
      note: '{{Tooltip|x=1|y}} and [[Link|with = sign]]',
    });
    expect(templateParams(page, 'Infobox location')).toBeNull();
  });

  it('reads every call, with unnamed parameters by position and either spelling of the name', () => {
    expect(templateCalls(page, 'Seasonal change').map((c) => c['1'])).toEqual([
      'this quest follows directly after [[X]] without completing [[Y]].',
      'second',
    ]);
    expect(templateCalls(page, 'Historical content')).toEqual([{}]);
  });
});

describe('sections, lists and tables', () => {
  const page = `intro
==Requirements==
* Must be level 5
==Objectives==
* Find the item
** (''Optional'') Hand it over
=== Notes ===
text
==Rewards==
*+1,000 [[EXP]]`;

  it('splits a page at its headings and keeps subsections with their section', () => {
    expect(sections(page).map((s) => [s.level, s.heading])).toEqual([
      [0, ''],
      [2, 'Requirements'],
      [2, 'Objectives'],
      [3, 'Notes'],
      [2, 'Rewards'],
    ]);
    expect(sectionBody(page, /^objectives$/i)).toContain('===Notes===\ntext');
    expect(sectionBody(page, /^objectives$/i)).not.toContain('EXP');
    expect(sectionBody(page, /^guide$/i)).toBeUndefined();
  });

  it('reads list items with their depth', () => {
    expect(bullets(sectionBody(page, /^objectives$/i))).toEqual([
      { depth: 1, text: 'Find the item' },
      { depth: 2, text: "(''Optional'') Hand it over" },
    ]);
    expect(bullets(sectionBody(page, /^rewards$/i))).toEqual([{ depth: 1, text: '+1,000 [[EXP]]' }]);
  });

  it('reads tables: header cells, attributes, image cells, cells on one line and cells over several lines', () => {
    const table = `{| class="wikitable"
! colspan=4 | Generator<br/>Note
|-
!Level !! Requirements
|-
![[File:Gate.png|240px]]
! style="text-align: left;" |Gate 3
|All || ✔
|-
!1
|
* 3 [[Spark plug]]
* Level 1 [[Hideout#Modules|Workbench]]
| 48 hours
|}
{|
|second
|}`;
    expect(tables(table)).toEqual([
      [
        ['Generator<br/>Note'],
        ['Level', 'Requirements'],
        ['[[File:Gate.png|240px]]', 'Gate 3', 'All', '✔'],
        ['1', '\n* 3 [[Spark plug]]\n* Level 1 [[Hideout#Modules|Workbench]]', '48 hours'],
      ],
      [['second']],
    ]);
  });
});
