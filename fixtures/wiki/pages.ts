/**
 * Sample pages of the Escape from Tarkov Wiki for tests and `npm run data:fixtures`, written like the
 * real pages (not their real text). Format: see parseStoreText in scripts/data/wiki-store.ts.
 * No backticks or dollar-brace pairs in here: this is a template literal.
 */
export default String.raw`
@page Debut
@categories Quests
{{Infobox quest
|image           =Debut Banner.png
|given by        =[[Prapor]]
|location        =[[Customs]]
|LL requirement  =1
|LL quests       =
|previous        =
|leads to        =[[Checking]]<br/>[[Shootout Picnic]]
|related         =
}}

'''{{PAGENAME}}''' is a [[Quests|Quest]] in ''[[Escape from Tarkov]]''. (Sample page for development, not the real wiki text.)

==Objectives==
* Eliminate 5 [[Scavs]] on [[Customs]]
* Hand over 2 [[MP-133 12ga pump-action shotgun|MP-133 shotguns]]

==Rewards==
* +1,700 [[EXP]]
* [[Prapor]] Rep <font color="green">'''+0.02'''</font>
* 15,000 Roubles

@page Checking
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Customs]]
|LL requirement  =1
|LL quests       =
|previous        =[[Debut]]
|leads to        =[[Delivery from the Past]]
}}

==Requirements==
* Must be level 2 to start this quest.

==Objectives==
* Find the [[Bronze pocket watch]] on [[Customs]]
* Hand over the pocket watch

==Rewards==
* +2,100 [[EXP]]
* [[Prapor]] Rep <font color="green">'''+0.03'''</font>

@page Shootout Picnic
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Woods]]
|LL requirement  =1
|LL quests       =
|previous        =[[Debut]]
|leads to        =[[Friend from the West - Part 1]]
}}

==Requirements==
* Must be level 5 to start this quest.

==Objectives==
* Eliminate 15 [[Scavs]] on [[Woods]]

==Rewards==
* +3,500 [[EXP]]

@page Delivery from the Past
@categories Quests, Seasonal changes
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Customs]], [[Factory]]
|LL requirement  =1
|LL quests       =
|previous        =[[Checking]]
|leads to        =[[BP Depot]]
}}

==Requirements==
* Must be level 5 to start this quest.
{{Seasonal change|the secure folder does not need to be found in raid.}}

==Objectives==
* Obtain the [[Secure Folder 0013]] on [[Factory]]
* Stash the folder in the break room on [[Customs]]

==Rewards==
* +4,300 [[EXP]]

@page BP Depot
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Customs]]
|LL requirement  =1
|LL quests       =
|previous        =[[Delivery from the Past]]
}}

==Requirements==
* Must be level 7 to start this quest.

==Objectives==
* Mark the fuel tanks on [[Customs]] with an [[MS2000 Marker]]

==Rewards==
* +4,000 [[EXP]]

@page Shortage
@categories Quests
{{Infobox quest
|given by        =[[Therapist]]
|location        =Any
|LL requirement  =1
|LL quests       =
|previous        =
|leads to        =[[Sanitary Standards - Part 1]]<br/>[[Operation Aquarius - Part 1]]
}}

==Objectives==
* Find 3 [[Salewa first aid kit]]s in raid
* Hand over the first aid kits

==Rewards==
* +1,500 [[EXP]]

@page Sanitary Standards - Part 1
@categories Quests
{{Infobox quest
|given by        =[[Therapist]]
|location        =Any
|LL requirement  =1
|LL quests       =
|previous        =[[Shortage]]
|leads to        =[[Sanitary Standards - Part 2]]
}}

==Requirements==
* Must be level 3 to start this quest.

==Objectives==
* Hand over 1 [[Gas analyzer]] found in raid

==Rewards==
* +2,900 [[EXP]]

@page Sanitary Standards - Part 2
@categories Historical content, Quests
{{Historical content}}
{{Infobox quest
|given by        =[[Therapist]]
|location        =Any
|previous        =[[Sanitary Standards - Part 1]]
}}

'''{{PAGENAME}}''' was a [[Quests|Quest]] in ''[[Escape from Tarkov]]''.

==Objectives==
* Hand over 2 [[Gas analyzer]]s found in raid

@page Operation Aquarius - Part 1
@categories Quests
{{Infobox quest
|given by        =[[Therapist]]
|location        =[[Customs]]
|LL requirement  =1
|LL quests       =2
|previous        =[[Shortage]]
}}

==Requirements==
* Must be level 4 to start this quest.

==Objectives==
* Locate the hidden water stash in the dorms on [[Customs]]

==Rewards==
* +3,300 [[EXP]]

@page Friend from the West - Part 1
@categories Quests
{{Infobox quest
|given by        =[[Skier]]
|location        =Any
|LL requirement  =1
|LL quests       =
|previous        =[[Shootout Picnic]]
}}

==Requirements==
* Must be level 10 to start this quest.

==Objectives==
* Eliminate 7 [[USEC]] PMC operatives
* Hand over 7 USEC dogtags

==Rewards==
* +8,000 [[EXP]]

@page Textile - Part 1
@categories Quests
{{Infobox quest
|given by        =[[Ragman]]
|location        =Any
|LL requirement  =2
|LL quests       =
|previous        =
}}

==Requirements==
* Must be level 12 to start this quest.

==Objectives==
* Hand over 5 [[Aramid fiber fabric]]s found in raid

==Rewards==
* +9,000 [[EXP]]

@page Gunsmith - Part 1
@categories Quests
{{Infobox quest
|given by        =[[Mechanic]]
|location        =Any
|LL requirement  =1
|LL quests       =
|previous        =
|leads to        =[[Introduction]]
}}

==Requirements==
* Must be level 2 to start this quest.

==Objectives==
* Modify an MP-133 to comply with the given specifications

==Rewards==
* +4,000 [[EXP]]

@page Introduction
@categories Quests
{{Infobox quest
|given by        =[[Mechanic]]
|location        =[[Woods]]
|LL requirement  =1
|LL quests       =
|previous        =[[Gunsmith - Part 1]]
}}

==Requirements==
* Must be level 8 to start this quest.

==Objectives==
* Find Jaeger's camp on [[Woods]]

==Rewards==
* +5,000 [[EXP]]

@page The Survivalist Path - Unprotected but Dangerous
@categories Quests
{{Infobox quest
|given by        =[[Jaeger]]
|location        =[[Woods]]
|LL requirement  =1
|LL quests       =
|previous        =[[Introduction]]
}}

==Requirements==
* Must be level 10 to start this quest.

==Objectives==
* Eliminate 5 [[Scavs]] without wearing body armor on [[Woods]]

==Rewards==
* +7,500 [[EXP]]

@page Keep Them in Line
@categories Event content, Quests
{{Event content}}
{{Infobox quest
|image           =Keep Them in Line Banner.png
|given by        =[[Mechanic]]
|location        =[[Customs]], [[Woods]]
|LL requirement  =
|LL quests       =
|previous        =[[Saving the Mole]]
|leads to        =
}}

'''{{PAGENAME}}''' is a [[Quests|Quest]] in ''[[Escape from Tarkov]]''.

==Requirements==
* Must be playing in the [[Season_1:_KORD_BREACH|Seasonal mode]].

==Objectives==
* Locate and neutralize [[Knight]] (In one raid)
* Locate and neutralize [[Big Pipe]] (In one raid)
* (''Optional'') Locate and neutralize [[Birdeye]] on [[Woods]]
* Survive and extract from the location (In one raid)

==Rewards==
* +65,000 [[EXP]]
* [[Mechanic]] Rep <font color="green">'''+0.03'''</font>
* 60,000 Roubles
* 1× [[Weapon case]]
* Unlocks purchase of [[Ophthalmoscope]] at [[Mechanic]] LL2

@page Uninvited Guests - Part 1
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Shoreline]]
|LL requirement  =
|LL quests       =
|previous        =
|leads to        =[[Uninvited Guests - Part 2]]<br/>[[Unanswered Calls]]
}}

==Requirements==
* Must be playing in the [[Season 1: KORD BREACH|Seasonal mode]].
* Reach 0.2 reputation with [[Prapor]].

==Objectives==
* Locate the Black Division camp on [[Shoreline]]
* Survive and extract from [[Shoreline]]

==Rewards==
* +6,000 [[EXP]]
* [[Prapor]] Rep <font color="green">'''+0.02'''</font>

@page Uninvited Guests - Part 2
@categories Quests
{{Infobox quest
|given by        =[[BTR Driver]]
|location        =[[Shoreline]], [[Woods]]
|LL requirement  =
|LL quests       =
|previous        =[[Uninvited Guests - Part 1]]
}}

==Requirements==
* Must be playing in the [[Season 1: KORD BREACH|Seasonal mode]].

==Objectives==
* Mark the Black Division vehicles on [[Woods]]

==Rewards==
* +5,000 [[EXP]]

@page Unanswered Calls
@categories Quests
{{Infobox quest
|given by        =[[Therapist]]
|location        =[[Ground Zero]]
|LL requirement  =
|LL quests       =
|previous        =[[Uninvited Guests - Part 1]]
}}

==Requirements==
* Must be playing in the [[Season 1: KORD BREACH|Seasonal mode]].
* Must be level 15 to start this quest.

==Objectives==
* Find the missing medical team on [[Ground Zero]]
* Hand over the found [[Medical records]]

==Rewards==
* +11,000 [[EXP]]
* [[Therapist]] Rep <font color="green">'''+0.03'''</font>

@page Timeout
@categories Historical content, Quests
{{Historical content}}
{{Infobox quest
|given by     =[[Mechanic]]
|location     =
|previous     =
}}

==Requirements==
* Must be playing in the [[Season 1: KORD BREACH|Seasonal mode]].
* [[Scavs#Scav karma|Scav karma]] of at least +2

@page Afterparty
@categories Event content, Historical content, Quests
{{Event content}}
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Customs]]
|previous        =[[Debut]]
}}

==Objectives==
* Locate and eliminate [[Reshala]]

@page Season 1: KORD BREACH
@categories Seasons
[[File:Season 1 KORD BREACH Banner.jpg|right|thumb|Season 1 banner]]
'''{{PAGENAME}}''' started on August 3, 2026 and ends on December 7, 2026. In this season, [[Black Division]] operatives roam on [[Woods]] and [[Shoreline]].

==Seasonal Modifiers==
These modifiers only apply to the seasonal PvP game mode.

====Global Modifiers====
{| class="wikitable sortable"
|-
! Icon
! Name
! Effect
|-
|[[File:No Insurance Modifier icon.png|60x60px]]
|No Insurance
|Cannot insure items before raid
|-
|[[File:Handyman Modifier icon.png|60x60px]]
|Handyman
|Item crafting time is reduced by 50%
Crafting skill starts at level 51
|-
|[[File:No FiR for Hideout Modifier icon.png|60x60px]]
|No FiR for Hideout
|Hideout zones don't require the Found in Raid status
|}

==Seasonal Quests==
* [[Uninvited Guests - Part 1]]
* [[Uninvited Guests - Part 2]]
* [[Unanswered Calls]]

@page Season 2: UNTAR Control
@categories Seasons
'''{{PAGENAME}}''' is the upcoming second season of the Seasonal mode.

==Seasonal Quests==
* To be announced

@page Events
@categories Escape from Tarkov
''For the [[Arena]], see [[Arena Events]].''

'''{{PAGENAME}}''' in ''[[Escape from Tarkov]]'' are limited time activities.

{{TOC limit|2|right}}

==The Goons and Black Division Conflict (20 November 2026)==
'''Only available in the [[Game_modes#Seasonal_PvP_game_mode|Seasonal PvP game mode]].'''
'''Gameplay Changes'''
* [[Knight]], [[Big Pipe]], and [[Birdeye]] appear in every raid on [[Customs]] and [[Woods]].
* Quest [[Keep Them in Line]] has been added.

{| style="border:1px solid #228b22; width:750px;"
| [[Image:Event_Icon.png|center|50px|link=]]
| style="text-align:center; font-size: 132%;" | This section describes past events.
| [[Image:Event_Icon.png|center|50px|link=]]
|}

==Harvest Festival (10 October 2026)==
'''Gameplay Changes'''
* Quest [[Afterparty]] has been added.

@page Hideout
@categories Hideout
The '''Hideout''' is the player's personal base.

==Modules==
{{Seasonal change|no items required for module upgrades need to be found in raid.}}
<div class="wds-tab__content wds-is-current">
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
* 1 [[Pliers]]
* 25,000 [[Roubles]]
|
* Powers the hideout
| 1 hour
|-
!2
|
* 1 [[Electric motor]]
* 2 [[Corrugated hose]]
* 1 [[Car battery]]
* Level 1 [[Hideout#Modules|Workbench]]
* [[Mechanic]] LL2
|
* Fuel consumption <font color="green">-10%</font>
| 4 hours
|-
!3
|
* 2 [[Electric motor]]
* 2 [[Car battery]]
* 1 [[Military power filter]] found [[Found in raid|<font color="red">in raid</font>]]
* Level 2 [[Hideout#Modules|Workbench]]
* Level 2 [[Hideout#Modules|Lavatory]]
* [[Mechanic]] LL3
|
* Fuel consumption <font color="green">-20%</font>
| 10 hours
|-
|}
</div><div class="wds-tab__content">
{| class="wikitable"
! colspan=4 | Lavatory
|-
!Level
!Requirements
!Function
!Construction Time
|-
!1
|
* 1 [[Toilet paper]]
* 1 [[Pack of soap]]
|
* Unlocks crafting
| 30 minutes
|-
!2
|
* 3 [[Corrugated hose]]
* 2 [[Duct tape]]
* Level 1 [[Hideout#Modules|Generator]]
|
* Craft time <font color="green">-10%</font>
| 3 hours
|-
!3
|
* 1 [[Electric drill]]
* 3 [[Corrugated hose]] found [[Found in raid|<font color="red">in raid</font>]]
* Level 2 [[Hideout#Modules|Generator]]
* [[Strength|Strength skill]] level 2
|
* Craft time <font color="green">-20%</font>
| 8 hours
|-
|}
</div><div class="wds-tab__content">
{| class="wikitable"
! colspan=4 | Medstation
|-
!Level
!Requirements
!Function
!Construction Time
|-
!1
|
* 1 [[Salewa first aid kit]] found [[Found in raid|<font color="red">in raid</font>]]
* 30,000 [[Roubles]]
|
* Health regeneration <font color="green">+10%</font>
| 30 minutes
|-
!2
|
* 1 [[Ophthalmoscope]]
* 2 [[Salewa first aid kit]] found [[Found in raid|<font color="red">in raid</font>]]
* Level 1 [[Hideout#Modules|Generator]]
* [[Therapist]] LL2
|
* Health regeneration <font color="green">+20%</font>
| 4 hours
|-
!3
|
* 1 [[LEDX Skin Transilluminator]] found [[Found in raid|<font color="red">in raid</font>]]
* 2 [[Ophthalmoscope]]
* Level 2 [[Hideout#Modules|Generator]]
* [[Therapist]] LL3
* [[Vitality|Vitality skill]] level 2
|
* Health regeneration <font color="green">+30%</font>
| 10 hours
|-
|}
</div><div class="wds-tab__content">
{| class="wikitable"
! colspan=4 | Workbench
|-
!Level
!Requirements
!Function
!Construction Time
|-
!1
|
* 1 [[Screwdriver]]
* 1 [[Pliers]]
* 2 [[Bolts]]
|
* Unlocks weapon crafting
| 45 minutes
|-
!2
|
* 2 [[Toolset]]
* 1 [[Electric drill]]
* Level 1 [[Hideout#Modules|Generator]]
* [[Mechanic]] LL2
|
* Craft time <font color="green">-10%</font>
| 6 hours
|-
!3
|
* 1 [[Toolset]]
* 2 [[Military circuit board]] found [[Found in raid|<font color="red">in raid</font>]]
* Level 3 [[Hideout#Modules|Generator]]
* [[Mechanic]] LL3
|
* Craft time <font color="green">-20%</font>
| 12 hours
|-
|}
</div>

@page Customs
@categories Locations
{{Infobox location
|image              =Customs Banner.png
|enemies            =[[Scavs]], [[Reshala]], [[Cultists]]
|players            =10-12
|duration           =40 minutes
}}
==Extractions==
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Extraction
!Name
!Faction
!Always available
|-
![[File:ZB-1011.png|240px]]
! style="text-align: left;" |ZB-1011
|PMC
|<font color="green">✔</font>
|-
![[File:Crossroads.png|240px]]
! style="text-align: left;" |Crossroads
|PMC
|<font color="green">✔</font>
|-
![[File:Old Gas Station Extraction.png|240px]]
! style="text-align: left;" |Old Gas Station
|PMC
|<font color="green">✔</font>
|-
![[File:Shack.png|240px]]
! style="text-align: left;" |Shack
|Scav
|<font color="green">✔</font>
|-
![[File:Smuggler's Boat.png|240px]]
! style="text-align: left;" |Smugglers' Boat
|All
|<font color="green">✔</font>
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
|At the dorms area
|[[Tokarev TT-33 7.62x25 TT pistol (Golden)]]
|2-4 guards
|}

==Transits==
{| class="wikitable"
!Transit
!Name
!Destination
|-
![[File:Customs transit factory.png|240px]]
! style="text-align: left;" |Transit to Factory
|[[Factory]]
|-
![[File:Customs transit interchange.png|240px]]
! style="text-align: left;" |Transit to Interchange
|[[Interchange]]
|}

@page Woods
@categories Locations
{{Infobox location
|enemies            =[[Scavs]], [[Shturman]], [[Cultists]]
|players            =10-14
|duration           =45 minutes
}}
==Extractions==
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Extraction
!Name
!Faction
|-
![[File:UN Roadblock.png|240px]]
! style="text-align: left;" |UN Roadblock
|PMC
|-
![[File:Outskirts.png|240px]]
! style="text-align: left;" |Outskirts
|PMC
|-
![[File:South V-Ex.png|240px]]
! style="text-align: left;" |South V-Ex
|PMC
|-
![[File:Old Station.png|240px]]
! style="text-align: left;" |Old Station
|Scav
|-
![[File:Factory Gate.png|240px]]
! style="text-align: left;" |Factory Gate
|All
|-
![[File:Bridge V-Ex.png|240px]]
! style="text-align: left;" |Bridge V-Ex
|PMC
|}

==Bosses==
{| class="wikitable sortable"
!Name
!Image
!Location
!Notable equipment
!Followers
|-
|[[Shturman]]
![[File:Shturman Portrait.png|frameless|140px|link=Shturman]]
|At the sawmill
|[[Shturman's stash key]]
|2 guards
|}

@page Factory
@categories Locations
{{Infobox location
|enemies            =Day: [[Scavs]], [[Tagilla]] <br/>Night: [[Scavs]], [[Tagilla]], [[Cultists]]
|players            =Day: 5-6 <br/>Night: 5-6
|duration           =Day: 20 minutes<br/>Night: 25 minutes
}}
==Extractions==
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Extraction
!Name
!Faction
|-
![[File:Fac Gate 3.png|240px]]
! style="text-align: left;" | Gate 3
|All
|-
![[File:Gate 0.png|240px]]
! style="text-align: left;" |Gate 0
|All
|-
![[File:Cellars.png|240px]]
! style="text-align: left;" |Cellars
|PMC
|}

==Bosses==
{| class="wikitable sortable"
!Name
!Image
! Location
|-
|[[Tagilla]]
![[File:Tagilla Portrait.png|frameless|140px|link=Tagilla]]
|Anywhere
|}
`;
