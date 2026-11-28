import { describe, expect, it } from 'vitest';
import { daysBetween, parseEvents, parseQuest, parseSeason, questInfobox, seasonRuns } from './wiki-pages.ts';

const page = (title: string, text: string, categories = ['Quests']) => ({ title, text, categories });

describe('parseQuest', () => {
  it('reads the infobox, requirements, objectives and rewards', () => {
    const quest = parseQuest(
      page(
        'Against the Conscience - Part 1',
        `{{Infobox quest
|given by        =[[Fence]]
|location        =[[Customs]], [[Shoreline]]
|LL requirement  =2
|LL quests       =3
|previous        =[[Hold the Lead]]<br/>[[Create a Distraction - Part 1]]<br/>[[Against the Conscience - Part 1#Requirements|see below]]
|reqkappa        =<font color="green">No</font>, but a subsequent quest <font color="red">Yes</font>
}}
==Requirements==
* Must be level 15 to start this quest.
* Reach Loyalty Level 2 with [[Prapor]] and [[Skier]].
* Reach 0.2 reputation with [[Jaeger]].
* This quest is only available to buyers of the "Edge of Darkness" edition.
* This quest is only obtainable by USEC PMCs.
* Must complete the quests:
** [[Hold the Lead]]
* [[Scavs#Scav karma|Scav karma]] of at least +2
{{Seasonal change|this quest follows directly after [[Create a Distraction - Part 1]] without completing [[Hold the Lead]].}}
{{Seasonal change|the quest requires 5 [[Lega Medal]]s.}}

==Objectives==
* Locate the [[Dorm overseer key|old champion's room]] on [[Customs]]
** (''Optional'') Locate and obtain the [[Dorm overseer key|key]]
* (Optional) Survive and extract

==Rewards==
* +11,700 [[EXP]]
** 12,000 with a bonus
* 1× [[HK 416A5 5.56x45 assault rifle]]`,
      ),
    );
    expect(quest).toEqual({
      title: 'Against the Conscience - Part 1',
      removed: false,
      event: false,
      seasonal: false,
      trader: 'Fence',
      locations: ['Customs', 'Shoreline'],
      tier: 2,
      tierQuests: 3,
      level: 15,
      loyalty: [
        { trader: 'Prapor', level: 2 },
        { trader: 'Skier', level: 2 },
      ],
      reputation: [{ trader: 'Jaeger', value: 0.2 }],
      seasonalSkips: ['Hold the Lead'],
      previous: ['Hold the Lead', 'Create a Distraction - Part 1'],
      previousAny: false,
      seasonalUnavailable: false,
      kappa: false,
      faction: 'usec',
      notes: [
        { kind: 'edition', text: 'Edge of Darkness' },
        { kind: 'text', text: 'Scav karma of at least +2' },
        { kind: 'seasonalChange', text: 'this quest follows directly after Create a Distraction - Part 1 without completing Hold the Lead.' },
        { kind: 'seasonalChange', text: 'the quest requires 5 Lega Medals.' },
      ],
      objectives: [
        { text: "Locate the old champion's room on Customs", optional: false },
        { text: 'Locate and obtain the key', optional: true, sub: true },
        { text: 'Survive and extract', optional: true },
      ],
      rewards: ['+11,700 [[EXP]]', '1× [[HK 416A5 5.56x45 assault rifle]]'],
    });
  });

  it('knows removed, event and seasonal quests, alternative prerequisites and quests the season does not have', () => {
    const removed = parseQuest(page('Signal - Part 3', '{{Historical content}}{{Infobox quest\n|given by=[[Mechanic]]\n|reqkappa=Yes}}', ['Historical content', 'Quests']));
    expect(removed).toMatchObject({ removed: true, kappa: true, trader: 'Mechanic', locations: [], tier: undefined });

    const seasonal = parseQuest(
      page(
        'Keep Them in Line',
        '{{Infobox quest\n|given by=[[Mechanic]]\n|previous=[[Saving the Mole]]}}\n==Requirements==\n* Must be playing in the [[Season_1:_KORD_BREACH|Seasonal mode]].',
        ['Event content', 'Quests'],
      ),
    );
    expect(seasonal).toMatchObject({ seasonal: true, event: true, previous: ['Saving the Mole'], notes: [] });

    const either = parseQuest(page('Shortage', '{{Infobox quest\n|previous =[[First in Line]]<br/>or<br/>[[Operation Aquarius]]\n|LL quests=1}}'));
    expect(either).toMatchObject({ previous: ['First in Line', 'Operation Aquarius'], previousAny: true, tierQuests: 1 });

    const gone = parseQuest(page('Hold the Lead', '{{Seasonal change|this quest cannot be obtained.}}{{Infobox quest\n|given by=[[Ref]]}}'));
    expect(gone).toMatchObject({ seasonalUnavailable: true, notes: [] });
  });

  it('reads the previous quests from the requirements when the infobox points there', () => {
    const collector = parseQuest(
      page(
        'Collector',
        `{{Infobox quest
|given by        =[[Fence]]
|PMC level       =40
|previous        =[[Collector#Requirements|See requirements]]
}}
==Requirements==
* Reach Loyalty Level 4 with [[Prapor]] and [[Jaeger]].
* Complete the quests:
** [[Chemical - Part 3]]
** [[Sew it Good - Part 2]]
* [[Scavs#Scav karma|Scav karma]] of at least +3
** [[Not a quest]]`,
      ),
    );
    expect(collector).toMatchObject({
      level: 40,
      previous: ['Chemical - Part 3', 'Sew it Good - Part 2'],
      loyalty: [
        { trader: 'Prapor', level: 4 },
        { trader: 'Jaeger', level: 4 },
      ],
      notes: [{ kind: 'text', text: 'Scav karma of at least +3' }],
    });
  });

  it('only reads pages with the quest infobox', () => {
    expect(questInfobox('{{Infobox skill|name=Immunity}}')).toBeNull();
    expect(questInfobox('{{Infobox quest|given by=[[Prapor]]}}')).toEqual({ 'given by': '[[Prapor]]' });
  });
});

describe('parseEvents', () => {
  const events = `intro
==The Goons and Black Division Conflict (20 November 2026)==
'''Only available in the [[Game_modes#Seasonal_PvP_game_mode|Seasonal PvP game mode]].'''
* [[Knight]], [[Big Pipe]], and [[Birdeye]] appear in every raid on [[Customs]].
* Quest [[Keep Them in Line]] has been added.
==Winter Sale (November 5, 2026)==
* New quests: [[Snowball]] and [[Ice Cold]]
{|
| This section describes past events.
|}
==Halloween 2026 (29 October 2026)==
* Quest [[Afterparty]] has been added.
==Not an event==
text`;

  it('lists the events above the "past events" notice as running', () => {
    expect(parseEvents(events, '2026-11-28')).toEqual([
      {
        name: 'The Goons and Black Division Conflict',
        heading: 'The Goons and Black Division Conflict (20 November 2026)',
        start: '2026-11-20',
        active: true,
        seasonalOnly: true,
        quests: ['Keep Them in Line'],
        changes: ['Knight, Big Pipe, and Birdeye appear in every raid on Customs.'],
      },
      {
        name: 'Winter Sale',
        heading: 'Winter Sale (November 5, 2026)',
        start: '2026-11-05',
        active: true,
        seasonalOnly: false,
        quests: ['Snowball', 'Ice Cold'],
        changes: [],
      },
      {
        name: 'Halloween 2026',
        heading: 'Halloween 2026 (29 October 2026)',
        start: '2026-10-29',
        active: false,
        seasonalOnly: false,
        quests: ['Afterparty'],
        changes: [],
      },
    ]);
  });

  it('counts recent events as running when the page has no notice', () => {
    const withoutNotice = events.replace('This section describes past events.', '');
    expect(parseEvents(withoutNotice, '2026-11-28').map((e) => e.active)).toEqual([true, false, false]);
    expect(parseEvents(withoutNotice, '2026-11-28', 25).map((e) => e.active)).toEqual([true, true, false]);
    expect(daysBetween('2026-11-20', '2026-11-28')).toBe(8);
  });
});

describe('parseSeason', () => {
  const season = parseSeason(
    page(
      'Season 1: KORD BREACH',
      `[[File:Banner.jpg|thumb]]
'''{{PAGENAME}}''' started on August 3, 2026 and ends on December 7, 2026.
==Seasonal Modifiers==
====Global Modifiers====
{| class="wikitable"
|-
! Icon
! Name
! Effect
|-
|[[File:No Insurance.png|60px]]
|No Insurance
|Cannot insure items before raid
|-
|[[File:Handyman.png|60px]]
|Handyman
|Item crafting time is reduced by 50%
Crafting skill starts at level 51
|}
==Seasonal Quests==
* [[Uninvited Guests - Part 1]]
* [[Cast the Net]]`,
      ['Seasons'],
    ),
  );

  it('reads the dates, the rules for everyone and the quests', () => {
    expect(season).toEqual({
      title: 'Season 1: KORD BREACH',
      start: '2026-08-03',
      end: '2026-12-07',
      quests: ['Uninvited Guests - Part 1', 'Cast the Net'],
      modifiers: [
        { name: 'No Insurance', effect: 'Cannot insure items before raid' },
        { name: 'Handyman', effect: 'Item crafting time is reduced by 50%; Crafting skill starts at level 51' },
      ],
    });
  });

  it('runs between its start and its end', () => {
    expect(seasonRuns(season, '2026-08-02')).toBe(false);
    expect(seasonRuns(season, '2026-08-03')).toBe(true);
    expect(seasonRuns(season, '2026-12-07')).toBe(true);
    expect(seasonRuns(season, '2026-12-08')).toBe(false);
    expect(seasonRuns({ ...season, end: undefined }, '2027-06-01')).toBe(true);
    expect(seasonRuns({ ...season, start: undefined }, '2026-09-01')).toBe(false);
  });
});
