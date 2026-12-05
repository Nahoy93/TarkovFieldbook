import { describe, expect, it } from 'vitest';
import { daysBetween, guidePictures, parseEvents, parseQuest, parseSeason, questInfobox, seasonRuns } from './wiki-pages.ts';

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
* Find 2 [[Gas analyzer]]s [[Found in raid|<font color="red">in raid</font>]]
* (Optional) Survive and extract

==Rewards==
* +11,700 [[EXP]]
** 12,000 with a bonus
* 1× [[HK 416A5 5.56x45 assault rifle]]

==Guide==
{|class="wikitable"
! colspan="6" |Related Quest Items
|-
!Icon
!Item name
!Amount
!Requirement
!'''[[Found in raid|Find in raid]]'''
!Notes
|-
![[File:Dorm overseer key icon.png|link=Dorm overseer key]]
|[[Dorm overseer key]]
|1
|Required
!N/A
|Unlocks the room between 209 and 211 in the three-story dorms on [[Customs]].
|-
|[[File:Gas analyzer icon.png|link=Gas analyzer]]
|[[Gas analyzer]]
|2
|Handover item
!<font color="red">Yes</font>
|}`,
      ),
    );
    expect(quest).toEqual({
      title: 'Against the Conscience - Part 1',
      removed: false,
      event: false,
      arena: false,
      seasonal: false,
      trader: 'Fence',
      locations: ['Customs', 'Shoreline'],
      tier: 2,
      tierQuests: 3,
      level: 15,
      levelPve: 15,
      loyalty: [
        { trader: 'Prapor', level: 2 },
        { trader: 'Skier', level: 2 },
      ],
      // Scav karma is Fence's reputation.
      reputation: [
        { trader: 'Jaeger', value: 0.2 },
        { trader: 'Fence', value: 2, compare: '>=' },
      ],
      seasonalSkips: ['Hold the Lead'],
      previous: ['Hold the Lead', 'Create a Distraction - Part 1'],
      previousStatus: {},
      previousAny: false,
      previousDelay: {},
      choices: [],
      seasonalUnavailable: false,
      kappa: false,
      faction: 'usec',
      notes: [
        { kind: 'edition', text: 'Edge of Darkness' },
        { kind: 'seasonalChange', text: 'this quest follows directly after Create a Distraction - Part 1 without completing Hold the Lead.' },
        { kind: 'seasonalChange', text: 'the quest requires 5 Lega Medals.' },
      ],
      objectives: [
        { text: "Locate the old champion's room on Customs", optional: false, links: ['Dorm overseer key', 'Customs'], foundInRaid: false },
        { text: 'Locate and obtain the key', optional: true, sub: true, links: ['Dorm overseer key'], foundInRaid: false },
        { text: 'Find 2 Gas analyzers in raid', optional: false, links: ['Gas analyzer'], foundInRaid: true, count: 2 },
        { text: 'Survive and extract', optional: true, links: [], foundInRaid: false },
      ],
      items: [
        {
          title: 'Dorm overseer key',
          icon: 'Dorm overseer key icon.png',
          count: 1,
          requirement: 'Required',
          foundInRaid: false,
          notes: 'Unlocks the room between 209 and 211 in the three-story dorms on Customs.',
        },
        { title: 'Gas analyzer', icon: 'Gas analyzer icon.png', count: 2, requirement: 'Handover item', foundInRaid: true },
      ],
      rewards: ['+11,700 [[EXP]]', '1× [[HK 416A5 5.56x45 assault rifle]]'],
      pictures: [],
      weapons: [],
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
      reputation: [{ trader: 'Fence', value: 3, compare: '>=' }],
      notes: [],
    });
    // "Scav karma of -1" means -1 or less.
    const compensation = parseQuest(page('Compensation for Damage - Trust', '{{Infobox quest\n|given by=[[Fence]]}}\n==Requirements==\n* [[Scavs#Scav karma|Scav karma]] of -1'));
    expect(compensation.reputation).toEqual([{ trader: 'Fence', value: -1, compare: '<=' }]);
  });

  it('knows the quests of Arena, the separate game', () => {
    const arena = parseQuest(page('Gladiator Life - Part 1', "{{Infobox quest\n|given by=[[Ref]]\n|location=[[Arena]]}}\n'''{{PAGENAME}}''' is a [[Quests|Quest]] in ''[[Escape from Tarkov Arena]]''."));
    expect(arena.arena).toBe(true);
    // Quests of the main game can take place in its Arena too.
    const main = parseQuest(page('Hold the Lead', "{{Infobox quest\n|given by=[[Ref]]\n|location=[[Arena]]}}\n'''{{PAGENAME}}''' is a [[Quests|Quest]] in ''[[Escape from Tarkov]]''."));
    expect(main.arena).toBe(false);
  });

  it('reads a level per game mode and the status a previous quest must have', () => {
    const prestige = parseQuest(page('New Beginning (Prestige 2)', '{{Infobox quest\n|PMC level =PvP: 30<br/>PvE: 20\n|previous =[[New Beginning (Prestige 1)]]}}'));
    expect(prestige).toMatchObject({ level: 30, levelPve: 20, previous: ['New Beginning (Prestige 1)'], previousStatus: {} });

    const delay = parseQuest(
      page('Another Shipping Delay', '{{Infobox quest\n|previous =Fail [[Hot Wheels]]<br/>[[Natural Exchange]]<br/>Accept [[Hobby Club]] (+10hr)}}'),
    );
    expect(delay).toMatchObject({
      previous: ['Hot Wheels', 'Natural Exchange', 'Hobby Club'],
      previousStatus: { 'hot wheels': 'failed', 'hobby club': 'active' },
      // The quest comes 10 hours after Hobby Club.
      previousDelay: { 'hobby club': { min: 600 } },
    });
    expect(parseQuest(page('Clip Their Wings', '{{Infobox quest\n|previous =[[False Call]] (+10-15min)}}')).previousDelay).toEqual({
      'false call': { min: 10, max: 15 },
    });
  });

  it('reads the quests a choice note names, but not itself', () => {
    const choice = parseQuest(
      page(
        'Big Customer',
        '{{Multiple choice|Once the van is marked, you have the choice to complete the quest with either [[Prapor]] ([[Big Customer]]), [[Therapist]] ([[Out of Curiosity]]) or [[Skier]] ([[Chemical - Part 4]]).}}\n{{Infobox quest\n|given by =[[Prapor]]\n|previous =Accept [[Chemical - Part 4]]}}',
      ),
    );
    // Traders and places are no quests; the build keeps the quests whose notes name each other.
    expect(choice.choices).toEqual(['Prapor', 'Therapist', 'Out of Curiosity', 'Skier', 'Chemical - Part 4']);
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

describe('guidePictures', () => {
  it('reads the gallery and large pictures of the guide, with captions and subsections, but no icons', () => {
    const text = `==Objectives==
* Find the [[Bronze pocket watch]]
[[File:Not in the guide.png|thumb|Elsewhere]]

==Guide==
{|class="wikitable"
! colspan="6" |Related Quest Items
|-
|[[File:Bronze pocket watch icon.png|link=Bronze pocket watch]]
|[[Bronze pocket watch]]
|}
The watch is in the truck. [[File:Roubles.png|20px]]
<li style="display: inline-block;"><gallery widths="300" heights="169" mode="packed">
File:Checking Map.png|Truck location marked on map
Bronze_pocket_watch_location.png|alt=The watch|The watch in the [[Machinery key|locked]] truck
File:Checking Map.png|Again
</gallery></li>
[[File:Truck from the road.jpg|thumb|300px|The truck seen from the road]]
===Second spawn===
<gallery>
File:Second spawn.png
</gallery>
[[File:Big but plain.png|400px]]

==Rewards==
[[File:Reward.png|thumb|A reward]]`;
    expect(guidePictures(text)).toEqual([
      { file: 'Checking Map.png', caption: 'Truck location marked on map' },
      { file: 'Bronze pocket watch location.png', caption: 'The watch in the locked truck' },
      { file: 'Truck from the road.jpg', caption: 'The truck seen from the road' },
      { file: 'Second spawn.png', section: 'Second spawn' },
      { file: 'Big but plain.png', section: 'Second spawn' },
    ]);
    expect(guidePictures('==Objectives==\n* Survive')).toEqual([]);
  });

  it('reads every Guide section of a page that has two', () => {
    const text = `==Guide==
{|class="wikitable"
|[[File:Processor icon.png|link=Processor]]
|}

==Guide==
In this quest you have to stash the items in the drug lab.
<gallery>
File:DrugLabMap.png|Drug lab location marked on map
</gallery>

{{Navbox quests}}`;
    expect(guidePictures(text)).toEqual([{ file: 'DrugLabMap.png', caption: 'Drug lab location marked on map' }]);
  });

  it('reads a Guide subsection inside the Guide section once', () => {
    const text = `==Guide==
===Guide===
<gallery>
File:Room map.png|Room marked on map
</gallery>`;
    expect(guidePictures(text)).toEqual([{ file: 'Room map.png', caption: 'Room marked on map', section: 'Guide' }]);
  });
});
