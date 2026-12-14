import { describe, expect, it } from 'vitest';
import type { GameData, GameMode, Task } from '../../src/data/types.ts';
import { buildSnapshot, objectiveType, slug, textItems, thumb } from './build.ts';
import type { WikiObjective } from './wiki-pages.ts';
import { fetchWiki, type WikiBundle } from './wiki.ts';
import { fileUrl, parseStoreText, storeGet } from './wiki-store.ts';

const TODAY = '2026-11-28';

const pages = parseStoreText(`
@page Debut
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|location =[[Customs]]
|LL requirement =1
}}
==Requirements==
* Must be level 2 to start this quest.
==Objectives==
* Eliminate 5 [[Scavs]] on [[Customs]]
* Hand over 2 [[Salewa]]s found [[Found in raid|<font color="red">in raid</font>]]
==Rewards==
* +1,700 [[EXP]]
* [[Prapor]] Rep <font color="green">'''+0.02'''</font>
* 15,000 Roubles
** 15,750 Roubles with [[Hideout#Modules|Intelligence Center]] Level 1
* 1× [[Weapon case]]
* +1 [[Strength]] skill level
* Unlocks purchase of [[Weapon case|a sturdy case]] at [[Prapor]] LL2
* Unlocks [[Lightkeeper]] as trader
* A festive hat

@page Checking
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|location =[[Customs]]
|LL requirement =2
|previous =Accept [[Debut]]
}}
==Objectives==
* Find the [[Bronze pocket watch]] on [[Customs]]
* Hand over the pocket watch
* Find 3 [[Gas analyzer]]s [[Found in raid|<font color="red">in raid</font>]]
* Hand over the items to [[Prapor]]
* Mark the fuel tanks on [[Customs]] with an [[MS2000 Marker]]
* Stash a [[Gas analyzer]] in the [[Machinery key|tanker truck]] on [[Customs]]
==Guide==
{|class="wikitable"
! colspan="6" |Related Quest Items
|-
!Icon
!Item name
!Amount
!Requirement
!Find in raid
|-
![[File:Machinery-key-Icon.png|link=Machinery key]]
|[[Machinery key]]
|1
|Required
!N/A
|}

@page Supply Run
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|PMC level =PvP: 10<br/>PvE: 8
|LL requirement =2
|LL quests =1
|previous =[[Debut]]<br/>or<br/>[[Checking]]
}}
==Requirements==
* This quest is only obtainable by BEAR PMCs.

@page Either Way
@categories Quests
{{Multiple choice|You can either complete this quest, or [[Immunity (quest)|Immunity]] from [[Therapist]].}}
{{Infobox quest
|given by =[[Prapor]]
|previous =[[Debut]]<br/>or<br/>[[Old Quest]]
}}

@page Lost Link
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|previous =[[Lost Quest]]<br/>[[Old Quest]]
}}

@page Old Quest
@categories Historical content, Quests
{{Historical content}}
{{Infobox quest
|given by =[[Prapor]]
}}

@page Immunity
@categories Skills
{{Infobox skill}}

@page Immunity (quest)
@categories Quests
{{Multiple choice|You can either complete this quest, or [[Either Way]] from [[Prapor]].}}
{{Infobox quest
|given by =[[Therapist]]
}}
==Requirements==
* Reach 0.2 reputation with [[Therapist]].
* [[Scavs#Scav karma|Scav karma]] of at least +2

@page Gladiator Life
@categories Quests
{{Infobox quest
|given by =[[Ref]]
|location =[[Arena]]
}}
'''{{PAGENAME}}''' is a [[Quests|Quest]] in ''[[Escape from Tarkov Arena]]''.

@page Hold the Lead
@categories Quests
{{Seasonal change|this quest cannot be obtained.}}
{{Infobox quest
|given by =[[Mechanic]]
}}

@page Against the Conscience
@categories Quests
{{Infobox quest
|given by =[[Mechanic]]
|previous =[[Hold the Lead]]<br/>[[Debut]]
}}
{{Seasonal change|this quest follows directly after [[Debut]] without completing [[Hold the Lead]].}}

@page Snowball
@categories Event content, Quests
{{Infobox quest
|given by =[[Santa]]
|location =[[Customs]]
}}

@page Night Watch
@categories Event content, Quests
{{Infobox quest
|given by =[[Mechanic]]
}}

@page Cast the Net
@categories Quests
{{Infobox quest
|given by =[[Mechanic]]
}}
==Requirements==
* Must be playing in the [[Season 1|Seasonal mode]].

@page Collector
@categories Quests
{{Infobox quest
|given by =[[Fence]]
|previous =[[Collector#Requirements|See requirements]]
}}
==Requirements==
* Complete the quests:
** [[Checking]]
** [[Supply Run]]

@page Trust but Verify
@categories Quests
{{Multiple choice|You can either complete this quest, or [[Debut]].}}
{{Infobox quest
|given by =[[Mechanic]]
|previous =[[Checking]] (+6hr)
}}

@page Keeper's Job
@categories Quests
{{Infobox quest
|given by =[[Lightkeeper]]
|previous =[[Trust but Verify]]
}}

@page Keeper's Second Job
@categories Quests
{{Infobox quest
|given by =[[Lightkeeper]]
}}

@page Season 1
@categories Seasons
'''Season 1''' started on August 3, 2026 and ends on December 7, 2026.
==Seasonal Quests==
* [[Cast the Net]]

@page Events
@categories Escape from Tarkov
==Winter Fun (20 November 2026)==
* Quest [[Snowball]] has been added.
==Black Division (21 November 2026)==
Only available in the [[Game modes|Seasonal PvP game mode]].
* Quest [[Night Watch]] has been added.

@page Customs
@categories Locations
{{Seasonal change|[[Black Division]] operatives roam the map.}}
{{Infobox location
|players =10-12
|duration =35 minutes
}}
==Description==
An industrial area.
==Usable Keys==
{| class="wikitable"
!Icon
!Key Name
!Used in Quest
|-
![[File:Machinery-key-Icon.png|link=Machinery key]]
|[[Machinery key]]
! style="color: green" |✔
|}
==Bosses==
{| class="wikitable"
!Name
!Location
!Followers
|-
|[[Reshala]]
|At the dorms
|2-4 guards
|-
|[[Partisan]]
|Everywhere
|None
|}
==Extractions==
{| class="wikitable"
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
|✔
|✘
| -
|
|-
![[File:Dorms V-Ex.png|240px]]
! style="text-align: left;" |Dorms V-Ex
|PMC
|✘
|✔
|[[File:5000 Roubles.png|link=Roubles]] per player
|By the dorms
|-
!
! style="text-align: left;" |Shack
|Scav
|✔
|✘
| -
|
|}
==Transits==
{| class="wikitable"
!Transit
!Name
!Faction
|-
!
! style="text-align: left;" |Transit to Night Factory
|All
|-
!
! style="text-align: left;" |Transit to Interchange
|All
|}
==Maps==
===3D Map===
[[File:re3mrCustoms2.jpg|800px]]

@page Factory
@categories Locations
{{Infobox location
|duration =Day: 20 minutes<br/>Night: 25 minutes
}}
==Extractions==
{| class="wikitable"
!Extraction
!Name
!Faction
|-
!
! style="text-align: left;" |Gate 3
|All
|}

@page Map:Customs
{"categories":[{"id":"1","name":"Locked"},{"id":"2","name":"Cache"},{"id":"3","name":"Locked Room"}],"markers":[{"categoryId":"1"},{"categoryId":"3"},{"categoryId":"2"}]}

@page Hideout
@categories Hideout
==Modules==
{{Seasonal change|no items required for module upgrades need to be found in raid.}}
<div class="wds-tabs__tab-label">[[File:Generator Portrait.png|47x45px|link=]] Generator</div>
{| class="wikitable"
! colspan=4 | Generator
|-
!1
|
* 2 [[Spark plug]] found [[Found in raid|<font color="red">in raid</font>]]
* 25,000 [[Roubles]]
| 1 hour
|-
!2
|
* 1 [[Salewa]]
* Level 1 [[Hideout#Modules|Workbench]]
* [[Mechanic]] LL2
* Level 2 [[Character skills#Strength|Strength]]
| 4 hours
|}
{| class="wikitable"
! colspan=4 | Workbench
|-
!1
|
* 1 [[Pliers]]
| 45 minutes
|}
{| class="wikitable"
! colspan=4 | Christmas Tree<br/>This module only appears in the Hideout for a limited time during Christmas.
|-
!1
|
* 1 [[Christmas tree ornament (Red)]]
| Instant
|}

@page Prapor
@categories Traders
{{Infobox character
|image =PraporFullRes.jpg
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
|}

@page Therapist
@categories Traders
{{Infobox character
|image =TherapistFullRes.jpg
}}

@page Mechanic
@categories Traders
{{Infobox character
}}
'''Note: To get access to Mechanic you need to complete the quest [[Debut]] from [[Prapor]].'''

@page Fence
@categories Traders
{{Infobox character
}}

@page Lightkeeper
@categories Traders
{{Infobox character
}}
The questline to obtain one starts with [[Trust but Verify]].

@page Salewa
@redirect Salewa first aid kit

@page Salewa first aid kit
@categories Medkits
{{Infobox item
|icon =Salewa icon.png
}}

@page Weapon case
@categories Containers & cases
{{Infobox item
|image =Weapon case.png
}}

@page Bronze pocket watch
@categories Quest Items
{{Infobox item
|icon =Watch icon.png
}}

@page Gas analyzer
@categories Electronics
{{Infobox item
|icon =Gas analyzer icon.png
}}

@page MS2000 Marker
@categories Special equipment
{{Infobox item
|icon =MS2000 icon.png
}}

@page Machinery key
@categories Keys
{{Infobox key
|icon =Machinery-key-Icon.png
}}
`);

let bundle: Promise<WikiBundle> | undefined;
const wiki = () => (bundle ??= fetchWiki({ get: storeGet(pages), pause: async () => {}, today: TODAY }));
const build = async (mode: GameMode): Promise<GameData> => buildSnapshot(await wiki(), mode, TODAY);
const task = (data: GameData, id: string) => data.tasks.find((t) => t.id === id) as Task;
const icon = (file: string, width = 64) => thumb(fileUrl(file), width);

describe('helpers', () => {
  it('make ids from titles, smaller pictures and objective types', () => {
    expect(slug("Gunsmith - Part 1")).toBe('gunsmith-part-1');
    expect(slug("Keeper's Job")).toBe('keeper-s-job');
    expect(thumb('https://img/a.png/revision/latest?cb=1', 64)).toBe('https://img/a.png/revision/latest/scale-to-width-down/64?cb=1');
    expect(thumb('https://img/a.png/revision/latest', 96)).toBe('https://img/a.png/revision/latest/scale-to-width-down/96');
    expect(['Hand over 2 items', 'Find and hand over 10 dogtags', 'Handover the folder', 'Find 3 kits', 'Mark the tank', 'Stash the folder', 'Eliminate 5 Scavs', 'Survive and extract', 'Sell 50 items', 'Talk to the driver'].map(objectiveType)).toEqual([
      'giveItem',
      'giveItem',
      'giveItem',
      'findItem',
      'mark',
      'plantItem',
      'shoot',
      'extract',
      'sellItem',
      'other',
    ]);
  });
});

describe('hand-overs that name no item', () => {
  const line = (text: string, more: Partial<WikiObjective> = {}): WikiObjective => ({ text, optional: false, links: [], foundInRaid: /found in raid/i.test(text), ...more });

  it('count their own words as the item, by the first number or "any"', () => {
    expect(textItems(line('Hand over any 10 items from the Food category'))).toEqual({ itemText: 'Hand over any 10 items from the Food category', count: 10 });
    expect(textItems(line('Hand over 50 found in raid WARTECH brand equipment'))).toEqual({
      itemText: 'Hand over 50 found in raid WARTECH brand equipment',
      count: 50,
      foundInRaid: true,
    });
    expect(textItems(line('Hand over 10 any in raid Russian grenades to Prapor'))).toMatchObject({ count: 10, foundInRaid: true });
    expect(textItems(line('Hand over any PMC figurine'))).toMatchObject({ count: 1 });
    expect(textItems(line("Hand over one of Reshala's guards' armor vest"))).toMatchObject({ count: 1 });
  });

  it('take "Hand over the items" from the find line before it', () => {
    const find = line('Find 4 items from the Medkits category in raid');
    expect(textItems(line('Hand over the items'), find)).toEqual({ itemText: 'Find 4 items from the Medkits category in raid', count: 4, foundInRaid: true });
  });

  it('leave lines without a count alone', () => {
    expect(textItems(line('Hand over the items'))).toEqual({});
    expect(textItems(line('Hand over the SV-98 rifle'))).toEqual({});
  });
});

describe('buildSnapshot', () => {
  it('builds the quests with ids from their titles, leaving out those of the past and of Arena', async () => {
    const pvp = await build('pvp');
    expect(pvp.tasks.map((t) => t.id).sort()).toEqual(
      ['against-the-conscience', 'checking', 'collector', 'debut', 'either-way', 'hold-the-lead', 'immunity', 'keeper-s-job', 'keeper-s-second-job', 'lost-link', 'snowball', 'supply-run', 'trust-but-verify'].sort(),
    );
    expect(task(pvp, 'immunity')).toMatchObject({ name: 'Immunity', traderId: 'therapist', wiki: 'https://escapefromtarkov.fandom.com/wiki/Immunity_(quest)' });
    expect(pvp.meta).toMatchObject({ mode: 'pvp', source: 'wiki', lang: 'en', counts: { tasks: 13, traders: 6, stations: 2, maps: 2 } });
    expect(pvp.meta.parts).toMatchObject({ quests: 'ok, 13 quests, 1 events', hideout: 'ok', maps: 'ok' });
  });

  it('reads requirements: level per mode, previous quests with their status, loyalty, counters and reputation', async () => {
    const [pvp, pve] = await Promise.all([build('pvp'), build('pve')]);
    expect(task(pvp, 'debut')).toMatchObject({ minLevel: 2, mapId: 'customs', requires: [], traderRequirements: [], progress: [] });
    // Its own tier needs that loyalty level.
    expect(task(pvp, 'checking')).toMatchObject({
      tier: 2,
      requires: [{ taskId: 'debut', status: ['active'] }],
      traderRequirements: [{ traderId: 'prapor', type: 'level', compare: '>=', value: 2 }],
    });
    // With a counter the counter stands for the tier, and says the same as "Debut or Checking".
    expect(task(pvp, 'supply-run')).toMatchObject({
      minLevel: 10,
      faction: 'bear',
      requires: [],
      traderRequirements: [],
      progress: [{ type: 'globalVariable', compare: '>=', value: 1, traderIds: ['prapor'], tier: { traderId: 'prapor', level: 2 } }],
    });
    expect(task(pvp, 'supply-run').notes).toBeUndefined();
    expect(task(pve, 'supply-run').minLevel).toBe(8);
    // Without a counter, one of several quests is a note the app checks.
    expect(task(pvp, 'either-way').notes).toEqual([{ kind: 'previousAny', text: 'Debut, Old Quest', quests: ['Debut', 'Old Quest'], taskIds: ['debut'] }]);
    // A previous quest that is not in the data stays a note, unless it was removed from the game.
    expect(task(pvp, 'lost-link')).toMatchObject({ requires: [], notes: [{ kind: 'previous', text: 'Lost Quest' }] });
    // Scav karma is Fence's reputation.
    expect(task(pvp, 'immunity').traderRequirements).toEqual([
      { traderId: 'therapist', type: 'reputation', compare: '>=', value: 0.2 },
      { traderId: 'fence', type: 'reputation', compare: '>=', value: 2 },
    ]);
  });

  it('makes the quests of a trader wait for the quest that opens the trader', async () => {
    const pvp = await build('pvp');
    const debut = { taskId: 'debut', status: ['complete'] };
    // Mechanic's page: "To get access to Mechanic you need to complete the quest [[Debut]]".
    expect(task(pvp, 'hold-the-lead').requires).toEqual([debut]);
    // Checking needs Debut only accepted, so the quest after it needs Debut done as well.
    expect(task(pvp, 'trust-but-verify').requires).toEqual([{ taskId: 'checking', status: ['complete'], delay: { min: 360 } }, debut]);
    // Through Hold the Lead or by its own requirement: Debut is not named twice.
    expect(task(pvp, 'against-the-conscience').requires).toEqual([
      { taskId: 'hold-the-lead', status: ['complete'] },
      debut,
    ]);
    // Debut's reward "Unlocks [[Lightkeeper]] as trader": his quest without previous quests needs it,
    // the one after Trust but Verify has it already.
    expect(task(pvp, 'keeper-s-second-job').requires).toEqual([debut]);
    expect(task(pvp, 'keeper-s-job').requires).toEqual([{ taskId: 'trust-but-verify', status: ['complete'] }]);
    expect(task(pvp, 'debut').requires).toEqual([]);
  });

  it('knows the quests of a choice: those whose choice notes name each other', async () => {
    const pvp = await build('pvp');
    expect(task(pvp, 'either-way').exclusive).toEqual(['immunity']);
    expect(task(pvp, 'immunity').exclusive).toEqual(['either-way']);
    // Debut's page names no choice.
    expect(task(pvp, 'trust-but-verify').exclusive).toBeUndefined();
    expect(task(pvp, 'debut').exclusive).toBeUndefined();
  });

  it('types the objectives and names the items to hand over, plant or mark with', async () => {
    const pvp = await build('pvp');
    const salewa = { id: 'salewa-first-aid-kit', name: 'Salewa first aid kit', icon: icon('Salewa icon.png') };
    expect(task(pvp, 'debut').objectives).toEqual([
      { id: 'debut-1', type: 'shoot', description: 'Eliminate 5 Scavs on Customs', optional: false, mapIds: ['customs'] },
      // "Salewa" leads to the item's page, which names it.
      { id: 'debut-2', type: 'giveItem', description: 'Hand over 2 Salewas found in raid', optional: false, mapIds: [], items: [salewa], count: 2, foundInRaid: true },
    ]);
    const checking = task(pvp, 'checking').objectives;
    // Quest items are no items to collect.
    expect(checking.map((o) => o.type)).toEqual(['findQuestItem', 'giveQuestItem', 'findItem', 'giveItem', 'mark', 'plantItem']);
    expect(checking[1].questItem).toEqual({ id: 'bronze-pocket-watch', name: 'Bronze pocket watch', icon: icon('Watch icon.png') });
    // "Hand over the items to [[Prapor]]" hands over what the find line before it names.
    expect(checking[3]).toMatchObject({ items: [{ id: 'gas-analyzer', name: 'Gas analyzer' }], count: 3, foundInRaid: true });
    expect(checking[4].markerItem).toMatchObject({ id: 'ms2000-marker', name: 'MS2000 Marker' });
    // The key to the place is no item to stash there.
    expect(checking[5].items).toMatchObject([{ id: 'gas-analyzer', name: 'Gas analyzer' }]);
    expect(task(pvp, 'checking').keys).toEqual([
      { mapId: 'customs', keys: [{ id: 'machinery-key', name: 'Machinery key', icon: icon('Machinery-key-Icon.png') }] },
    ]);
  });

  it('reads the rewards', async () => {
    const pvp = await build('pvp');
    const case_ = { id: 'weapon-case', name: 'Weapon case', icon: icon('Weapon case.png') };
    expect(task(pvp, 'debut').rewards).toEqual({
      xp: 1700,
      standing: [{ traderId: 'prapor', value: 0.02 }],
      items: [
        { item: { id: 'roubles', name: 'Roubles' }, count: 15000 },
        { item: case_, count: 1 },
      ],
      offers: [{ traderId: 'prapor', level: 2, item: { ...case_, name: 'a sturdy case' } }],
      skills: [{ name: 'Strength', level: 1 }],
      traders: [{ id: 'lightkeeper', name: 'Lightkeeper' }],
      other: ['A festive hat'],
    });
  });

  it('marks what Kappa and Lightkeeper need', async () => {
    const pvp = await build('pvp');
    // The Collector and what it needs; of either-or quests none in particular.
    expect(pvp.tasks.filter((t) => t.kappa).map((t) => t.id).sort()).toEqual(['checking', 'collector', 'debut', 'supply-run']);
    // The quests before his first one, whose chain holds the quest his page names.
    expect(pvp.tasks.filter((t) => t.lightkeeper).map((t) => t.id).sort()).toEqual(['checking', 'debut', 'trust-but-verify']);
  });

  it('has the running events, and in the seasonal mode the season with its own rules', async () => {
    const [pvp, seasonal] = await Promise.all([build('pvp'), build('seasonal')]);
    expect(pvp.events).toEqual([
      { id: 'winter-fun', name: 'Winter Fun', kind: 'event', start: '2026-11-20', wiki: 'https://escapefromtarkov.fandom.com/wiki/Events#Winter_Fun_(20_November_2026)', taskIds: ['snowball'], seasonalOnly: false },
    ]);
    // Santa has no page, but gives a quest.
    expect(pvp.traders.map((t) => t.id)).toEqual(['prapor', 'therapist', 'fence', 'mechanic', 'lightkeeper', 'santa']);
    expect(pvp.tasks.some((t) => t.id === 'cast-the-net' || t.id === 'night-watch')).toBe(false);

    expect(seasonal.events?.map((e) => [e.id, e.kind, e.taskIds, e.seasonalOnly])).toEqual([
      ['winter-fun', 'event', ['snowball'], false],
      ['black-division', 'event', ['night-watch'], true],
      ['season-1', 'season', ['cast-the-net'], true],
    ]);
    // Hold the Lead cannot be obtained there, and the next quest skips it.
    expect(seasonal.tasks.some((t) => t.id === 'hold-the-lead')).toBe(false);
    expect(task(seasonal, 'against-the-conscience')).toMatchObject({
      requires: [{ taskId: 'debut', status: ['complete'] }],
      notes: [{ kind: 'seasonalChange', text: 'this quest follows directly after Debut without completing Hold the Lead.' }],
    });
    expect(task(pvp, 'against-the-conscience').requires.map((r) => r.taskId)).toEqual(['hold-the-lead', 'debut']);
    expect(task(pvp, 'against-the-conscience').notes).toBeUndefined();
  });

  it('builds the traders and the hideout', async () => {
    const [pvp, seasonal] = await Promise.all([build('pvp'), build('seasonal')]);
    expect(pvp.traders[0]).toEqual({ id: 'prapor', name: 'Prapor', levels: [{ level: 1 }, { level: 2, playerLevel: 6, reputation: 0.7 }], image: icon('PraporFullRes.jpg', 128) });
    // The Christmas Tree is there for a limited time only.
    expect(pvp.hideout.map((s) => s.id)).toEqual(['generator', 'workbench']);
    const [generator] = pvp.hideout;
    expect(generator.image).toBe(icon('Generator Portrait.png', 96));
    expect(generator.levels[0]).toEqual({
      level: 1,
      constructionTime: 3600,
      items: [
        { item: { id: 'spark-plug', name: 'Spark plug' }, count: 2, foundInRaid: true },
        { item: { id: 'roubles', name: 'Roubles' }, count: 25000, foundInRaid: false },
      ],
      stations: [],
      skills: [],
      traders: [],
    });
    expect(generator.levels[1]).toMatchObject({
      items: [{ item: { id: 'salewa-first-aid-kit', name: 'Salewa first aid kit' }, count: 1, foundInRaid: false }],
      // The wiki's table leaves out the level before.
      stations: [
        { stationId: 'generator', level: 1 },
        { stationId: 'workbench', level: 1 },
      ],
      skills: [{ name: 'Strength', level: 2 }],
      traders: [{ traderId: 'mechanic', level: 2 }],
    });
    // The season needs nothing found in raid for the hideout.
    expect(seasonal.hideout[0].levels[0].items[0].foundInRaid).toBe(false);
  });

  it('builds the maps from the location pages and the interactive maps', async () => {
    const [pvp, seasonal] = await Promise.all([build('pvp'), build('seasonal')]);
    const [customs, factory] = pvp.maps;
    expect(customs).toEqual({
      id: 'customs',
      name: 'Customs',
      wiki: 'https://escapefromtarkov.fandom.com/wiki/Customs',
      description: 'An industrial area.',
      raidDuration: 35,
      players: '10-12',
      // The wiki gives no spawn chances.
      bosses: [
        { name: 'Reshala', followers: '2-4 guards', location: 'At the dorms' },
        { name: 'Partisan', location: 'Everywhere' },
      ],
      extracts: [
        { name: 'Crossroads', faction: 'shared', image: icon('Crossroads.png', 320) },
        { name: 'Dorms V-Ex', faction: 'pmc', requirement: '5000 Roubles per player', note: 'By the dorms', always: false, singleUse: true, image: icon('Dorms V-Ex.png', 320) },
        { name: 'Shack', faction: 'scav' },
      ],
      // "Night Factory" is the factory's page.
      transits: [
        { name: 'Transit to Night Factory', toMapId: 'factory' },
        { name: 'Transit to Interchange', toMapId: null },
      ],
      keys: [{ id: 'machinery-key', name: 'Machinery key', icon: icon('Machinery-key-Icon.png'), quest: true }],
      pictures: [{ title: '3D Map', url: fileUrl('Re3mrCustoms2.jpg'), thumb: icon('Re3mrCustoms2.jpg', 480) }],
      interactive: { url: 'https://escapefromtarkov.fandom.com/wiki/Map:Customs', locked: 2, caches: 1 },
    });
    expect(factory).toMatchObject({ id: 'factory', raidDuration: 20, extracts: [{ name: 'Gate 3', faction: 'shared' }] });
    expect(factory.interactive).toBeUndefined();
    expect(seasonal.maps[0].notes).toEqual([{ kind: 'seasonalChange', text: 'Black Division operatives roam the map.' }]);
  });
});

describe('Gunsmith quests', () => {
  it('give the weapon, what it must have and the example build, with icons and pictures', async () => {
    const { fixtureSnapshot } = await import('./fixtures.ts');
    const data = await fixtureSnapshot('pvp', TODAY);
    const [build] = task(data, 'gunsmith-mp-133').weaponBuilds ?? [];
    expect(build.weapon).toMatchObject({ id: 'mp-133-12ga-pump-action-shotgun', name: 'MP-133 12ga pump-action shotgun' });
    expect(build.weapon.icon).toBe(icon('MP-133 icon.png'));
    expect(build.specs.map((s) => [s.kind, s.compare, s.value])).toEqual([
      ['durability', undefined, 60],
      ['ergonomics', '>=', 45],
      ['recoil', '<=', 850],
      ['size', '<=', 4],
      ['magazine', '>=', 5],
      ['tacticalDevice', undefined, undefined],
      ['part', undefined, undefined],
    ]);
    const grip = build.specs[6];
    expect(grip).toMatchObject({ variant: 'Black', parts: [{ id: 'mp-133-153-plastic-pistol-grip', icon: icon('shottypistolgripstockicon.png') }] });
    expect(build.notes).toEqual(['This build is based on a standard MP-133 from Jaeger LL1.']);
    expect(build.shopping[0]).toMatchObject({
      item: { id: 'mp-133-custom-plastic-forestock-with-rails' },
      sellers: [
        { traderId: 'mechanic', trader: 'Mechanic', offers: ['LL1 (Barter)'] },
        { traderId: 'jaeger', trader: 'Jaeger', offers: ['LL2'] },
      ],
    });
    expect(build.shopping[1]).toEqual({ heading: 'OR' });
    expect(build.pictures).toEqual([
      { url: fileUrl('Gunsmithpart1Modding.png'), thumb: thumb(fileUrl('Gunsmithpart1Modding.png'), 480) },
      { url: fileUrl('Gunsmithpart1Modding2.png'), thumb: thumb(fileUrl('Gunsmithpart1Modding2.png'), 480) },
    ]);
    expect(task(data, 'debut').weaponBuilds).toBeUndefined();
  });
});
