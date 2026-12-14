/**
 * Sample pages of the Escape from Tarkov Wiki for tests and `npm run data:fixtures`, written like the
 * real pages (not their real text): quests, events and a season, the hideout, locations with an
 * interactive map, traders and item pages. File names are those of real pictures, so the sample
 * snapshot shows them when there is network. Format: see parseStoreText in scripts/data/wiki-store.ts.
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
![[File:Machinery-key-Icon.png|link=Machinery key]]
|[[Machinery key]]
|1
|Required
!N/A
|Opens the truck with the watch.
|-
|[[File:Bronze pocket watch icon.png|link=Bronze pocket watch]]
|[[Bronze pocket watch]]
|1
|Handover item
!N/A
|''This [[Quests#Quest items|quest item]] can only be found if the quest is active.''
|}
The watch lies in the tanker truck at the construction site.
<li style="display: inline-block;"><gallery widths="300" heights="169" mode="packed">
File:Checking Map.png|Truck location marked on map
File:Bronze pocket watch location.png|The watch in the [[Machinery key|locked]] truck
</gallery></li>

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
* Find 3 [[Salewa first aid kit]]s [[Found in raid|<font color="red">in raid</font>]]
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
* Hand over 1 [[Gas analyzer]] found [[Found in raid|<font color="red">in raid</font>]]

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
|PMC level       =PvP: 10<br/>PvE: 8
|LL requirement  =1
|LL quests       =
|previous        =[[Shootout Picnic]]
}}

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

@page Gunsmith - MP-133
@categories Quests
{{Infobox quest
|given by        =[[Mechanic]]
|location        =
|LL requirement  =1
|LL quests       =
|previous        =
|leads to        =[[Introduction]]
}}

==Requirements==
* Must be level 2 to start this quest.

==Objectives==
* Modify an [[MP-133]] to comply with the given specifications

==Rewards==
* +3,000 [[EXP]]

==Guide==
[[MP-133]] specifications:
* 60 Durability
* 45 or greater ergonomics
* 850 or less recoil
* 4 or fewer cells of space
* A magazine with a capacity of at least 5
* Any [[Weapon mods#Tactical combo devices|tactical device]] (such as the [[NcSTAR Tactical Blue Laser]])
* [[MP-133/153 plastic pistol grip]] (Black)

==Build==
'''This is one example of many possible configurations.'''
====<font color="red">Notes:</font>====
* This build is based on a standard [[MP-133]] from [[Jaeger]] LL1.
* The quest check mark is not consistent even when all requirements are met, it not being present doesn't mean the gun can't be handed over.
<div style="display:table"><tabber>Shopping List=
<div class="mobileonly">'''Shopping List'''</div>
{| class="wikitable sortable"
!Icon
!Attachment
!Sold By
!Loyalty Level
|-
![[File:Custommp133.png|frameless|link=MP-133 custom plastic forestock with rails]]
|[[MP-133 custom plastic forestock with rails]]
|[[Mechanic]]<hr/>[[Jaeger]]
|LL1 (Barter)<hr/>LL2
|-
! colspan="4" |OR
|-
![[File:shottypistolgripstockicon.png|frameless|link=MP-133/153 plastic pistol grip]]
|[[MP-133/153 plastic pistol grip]]
|[[Jaeger]]
|LL1
|}
|-|Inspect View=
<div class="mobileonly">'''Inspect View'''</div>
[[File:Gunsmithpart1Modding2.png|link={{filepath:Gunsmithpart1Modding2.png}}]]
|-|Modding Screen=
<div class="mobileonly">'''Modding Screen'''</div>
[[File:Gunsmithpart1Modding.png|800px|link={{filepath:Gunsmithpart1Modding.png}}]]
</tabber></div>

@page Introduction
@categories Quests
{{Infobox quest
|given by        =[[Mechanic]]
|location        =[[Woods]]
|LL requirement  =1
|LL quests       =
|previous        =[[Gunsmith - MP-133]]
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
<div class="wds-tabber"><div class="wds-tabs__wrapper"><ul class="wds-tabs">
<li class="wds-tabs__tab wds-is-current"><div class="wds-tabs__tab-label">[[File:Generator Portrait.png|47x45px|link=]] Generator</div></li>
<li class="wds-tabs__tab"><div class="wds-tabs__tab-label">[[File:Lavatory Portrait.png|41x53px|link=]] Lavatory</div></li>
<li class="wds-tabs__tab"><div class="wds-tabs__tab-label">[[File:Medstation Portrait.png|38x40px|link=]] Medstation</div></li>
<li class="wds-tabs__tab"><div class="wds-tabs__tab-label">[[File:Workbench Portrait.png|44x44px|link=]] Workbench</div></li>
<li class="wds-tabs__tab"><div class="wds-tabs__tab-label">[[File:Christmas Tree Portrait.png|34x46px|link=]] Christmas Tree</div></li>
</ul></div>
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
* 1 [[Salewa]] found [[Found in raid|<font color="red">in raid</font>]]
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
</div><div class="wds-tab__content">
{| class="wikitable"
! colspan=4 | Christmas Tree<br/><font color="red">Note:</font> This module only appears in the Hideout for a limited time during Christmas.
|-
!Level
!Requirements
!Function
!Construction Time
|-
!1
|
* 1 [[Christmas tree ornament (Red)]] found [[Found in raid|<font color="red">in raid</font>]]
* Level 1 [[Hideout#Modules|Generator]]
|
* Adds the Christmas lights
|
* Instant
|}
</div></div>

@page Customs
@categories Locations
{{Infobox location
|image              =Customs Banner.png
|enemies            =[[Scavs]], [[Reshala]], [[Cultists]]
|players            =10-12
|duration           =35 minutes
}}

'''{{PAGENAME}}''' is a [[Map of Tarkov|location]] in ''[[Escape from Tarkov]]''. (Sample page for development, not the real wiki text.)

==Description==
An industrial area next to the factory, with a customs terminal, fuel storage, offices and dorms.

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
|[[Tokarev TT-33 7.62x25 TT pistol (Golden)]]
|2-4 heavily armed guards
|-
|[[Partisan]]
![[File:Partisan Portrait.png|frameless|140px|link=Partisan]]
|Has to be expected everywhere
|[[Partisan's bag]]
|None
|}

==Extractions==
To locate the extractions use the [[Customs#Maps|maps]] below the table.
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Extraction
!Name
!Faction
!Always available
!Single-Use
!Requirements
!Notes
|-
![[File:ZB-1011.png|240px]]
! style="text-align: left;" |ZB-1011
|PMC
|<font color="green">✔</font>
|<font color="red">✘</font>
| -
|
|-
![[File:Crossroads.png|240px]]
! style="text-align: left;" |Crossroads
|All
|<font color="green">✔</font>
|<font color="red">✘</font>
| -
|
|-
![[File:Old Gas Station Extraction.png|240px]]
! style="text-align: left;" |Old Gas Station
|PMC
|<font color="green">✔</font>
|<font color="red">✘</font>
| -
|Behind the old gas station.
|-
![[File:Dorms V-Ex.png|240px]]
! style="text-align: left;" |Dorms V-Ex
|PMC
|<font color="red">✘</font>
|<font color="green">✔</font>
|[[File:5000 Roubles.png|link=Roubles]] per player
'''Maximum of 4 players'''
|The fee amount is influenced by your [[Scavs#Scav karma|Scav karma]].
|-
![[File:Shack.png|240px]]
! style="text-align: left;" |Shack
|Scav
|<font color="green">✔</font>
|<font color="red">✘</font>
| -
|
|-
![[File:Smuggler's Boat.png|240px]]
! style="text-align: left;" |Smugglers' Boat
|All
|<font color="red">✘</font>
|<font color="red">✘</font>
| -
|The boat is not there in every raid.
|}

==Transits==
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Transit
!Name
!Faction
!Always available
!Single-Use
!Requirements
!Notes
|-
![[File:CustomsTransitToFactory.png|240px]]
! style="text-align: left;" |Transit to Factory
|All
|<font color="green">✔</font>
|<font color="red">✘</font>
|Only available 1 min after raid start
|Next to the Old Gas Station extraction
|-
![[File:CustomsTransitToInterchange.png|240px]]
! style="text-align: left;" |Transit to Interchange
|All
|<font color="green">✔</font>
|<font color="red">✘</font>
|Only available 1 min after raid start
|Inside the bus at the trailer park
|}

==Maps==
===Interactive Map===
Click [[File:FS.png|link=]] for fullscreen. Separate map page [[Map:Customs|here]].
<interactive-map name="Customs" width="800px"/>

===3D Map===
[[File:re3mrCustoms2.jpg|800px|link={{filepath:re3mrCustoms2.jpg}}]]

===Isometric Map Dorms===
[[File:CustomsDormsByre3mr.jpg|800px|link={{filepath:CustomsDormsByre3mr.jpg}}]]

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

@page Collector
@categories Quests
{{Infobox quest
|given by        =[[Fence]]
|location        =
|PMC level       =40
|LL requirement  =
|LL quests       =
|previous        =[[Collector#Requirements|See requirements]]
}}

==Requirements==
* Reach Loyalty Level 4 with [[Prapor]].
* [[Scavs#Scav karma|Scav karma]] of at least +3
* Complete the quests:
** [[BP Depot]]
** [[Shortage]]

==Objectives==
* Hand over the found <font color="red">in raid</font> item: [[Bronze lion figurine]]

==Rewards==
* [[Secure container Kappa]]

@page First Introduction
@categories Quests
{{Infobox quest
|given by        =[[Ref]]
|location        =[[Arena]]
|previous        =
}}

'''{{PAGENAME}}''' is a [[Quests|Quest]] in ''[[Escape from Tarkov Arena]]''.

==Objectives==
* Play a match in Last Hero or CheckPoint mode

@page Prapor
@categories Traders
{{Infobox character
|image      =PraporFullRes.jpg
|full name  =Pavel Yegorovich Romanenko
}}

'''{{PAGENAME}}''' is a [[Trading#Traders|trader]] in ''[[Escape from Tarkov]]''. (Sample page.)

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
|-
|Lvl 4
|36
|7.90
|}

@page Therapist
@categories Traders
{{Infobox character
|image      =TherapistFullRes.jpg
}}

==Loyalty Level Requirements==
{|class="wikitable"
!Loyalty Lvl
!Required Lvl
!Required Rep
|-
|Lvl 2
|5
|0.60
|-
|Lvl 3
|18
|2.10
|-
|Lvl 4
|37
|5.80
|}

@page Skier
@categories Traders
{{Infobox character
|image      =SkierFullRes.jpg
}}

==Loyalty Level Requirements==
{|class="wikitable"
!Loyalty Lvl
!Required Lvl
!Required Rep
|-
|Lvl 2
|7
|0.60
|-
|Lvl 3
|22
|2.10
|-
|Lvl 4
|38
|5.80
|}

@page Mechanic
@categories Traders
{{Infobox character
|image      =Sergey Arsenyevich Samoylov.jpg
}}

==Loyalty Level Requirements==
{|class="wikitable"
!Loyalty Lvl
!Required Lvl
!Required Rep
|-
|Lvl 2
|12
|0.60
|-
|Lvl 3
|26
|2.30
|-
|Lvl 4
|40
|7.60
|}

@page Ragman
@categories Traders
{{Infobox character
|image      =Ragpickerbanner.jpg
}}

==Loyalty Level Requirements==
{|class="wikitable"
!Loyalty Lvl
!Required Lvl
!Required Rep
|-
|Lvl 2
|12
|0.50
|-
|Lvl 3
|27
|2.00
|-
|Lvl 4
|42
|6.50
|}

@page Jaeger
@categories Traders
{{Infobox character
|image      =Jaeger.jpg
}}

==Loyalty Level Requirements==
{|class="wikitable"
!Loyalty Lvl
!Required Lvl
!Required Rep
|-
|Lvl 2
|9
|0.60
|-
|Lvl 3
|17
|2.10
|-
|Lvl 4
|33
|7.30
|}

@page Fence
@categories Traders
{{Infobox character
|image      =FenceFullRes.png
}}

==Loyalty Level Requirements==
{| class="wikitable"
!Loyalty Lvl
!Required Lvl
!Required Rep
|-
|Lvl 4
|1
|6.00
|}

@page BTR Driver
@categories Traders
{{Infobox character
|image      =BTR Driver Portrait.png
}}

'''{{PAGENAME}}''' drives the BTR on [[Streets of Tarkov]] and [[Woods]]. (Sample page.)

@page Trading
@categories Traders
'''Trading''' is how players buy and sell items. (Sample page; not a trader.)

@page MP-133 12ga pump-action shotgun
@categories Shotguns, Weapons
{{Infobox weapon
|image              =MP-133 12ga pump-action shotgun.png
|icon               =MP-133 icon.png
|type               =Shotgun
}}

@page MP-133
@redirect MP-133 12ga pump-action shotgun

@page Bronze pocket watch
@categories Quest Items
{{Infobox item
|image              =Bronze pocket watch.png
|icon               =Bronze pocket watch icon.png
|type               =Quest item
}}

@page Machinery key
@categories Keys
{{Infobox key
|image              =Key-Type5.png
|icon               =Machinery-key-Icon.png
|type               =[[Keys & Intel|Key]]
}}

@page Secure Folder 0013
@categories Quest Items
{{Infobox item
|icon               =Secure Folder 0013 icon.png
|type               =Quest item
}}

@page MS2000 Marker
@categories Special equipment
{{Infobox item
|image              =MS2000 Marker.png
|icon               =MS2000 Marker icon.png
|type               =Special item
}}

@page Salewa first aid kit
@categories Medkits
{{Infobox item
|image              =EFT Salewa-First-Aid-Kit.png
|icon               =EFT Salewa-First-Aid-Kit Icon 2.png
|type               =Medkit
}}

==Location==
*[[Medcase]]
*[[Reshala]] and his guards

@page Salewa
@redirect Salewa first aid kit

@page Gas analyzer
@categories Electronics
{{Infobox item
|icon               =Gas analyzer icon.png
|type               =Electronics
}}

==Location==
*[[Toolbox]]
* [[Technical supply crate]]
* In [[PC block]]s

==Key Location==
* Not a key: this section is left out.

@page Aramid fiber fabric
@categories Building materials
{{Infobox item
|icon               =Aramid fiber fabric icon.png
|type               =Building material
}}

@page Medical records
@categories Quest Items
{{Infobox item
|icon               =Medical records icon.png
|type               =Quest item
}}

@page Crafts
'''Crafts''' are made in the [[hideout]]. (Sample page, not the real crafts.)

==List of crafts==
===Medstation===
{| class="wikitable mw-collapsible" style="text-align: center;" sortable" width: auto;"
|+ class="nowrap" |
!style="width:Auto;"|Needed items
!colspan =3 style="width:Auto;"|Module and time
!style="width:Auto;"|Produced items
|-
![[File:Gas analyzer icon.png|link=Gas analyzer]] x1<br/>[[Gas analyzer]]<br/>+<br/>[[File:Aramid fiber fabric icon.png|link=Aramid fiber fabric]] x2<br/>[[Aramid fiber fabric]]
!<big>→</big>
!<big>[[Hideout#Modules|Medstation level 1]]</big><br/>1 h 30 min
!<big>→</big>
![[File:EFT Salewa-First-Aid-Kit Icon 2.png|link=Salewa first aid kit]] x1<br/>[[Salewa first aid kit]]
|}

===Workbench===
{| class="wikitable mw-collapsible" style="text-align: center;" sortable" width: auto;"
|+ class="nowrap" |
!style="width:Auto;"|Needed items
!colspan =3 style="width:Auto;"|Module and time
!style="width:Auto;"|Produced items
|-
![[File:Spark plug icon.png|link=Spark plug]] x2<br/>[[Spark plug]]<br/>+<br/>[[File:Screwdriver tool.png|link=Screwdriver]] x1<br/>[[Screwdriver]]
!<big>→</big>
!<big>[[Hideout#Modules|Workbench level 1]]</big><br/>45 minutes
!<big>→</big>
![[File:Gas analyzer icon.png|link=Gas analyzer]] x1<br/>[[Gas analyzer]]
|-
![[File:Gas analyzer icon.png|link=Gas analyzer]] x2<br/>[[Gas analyzer]]
!<big>→</big>
!<big>[[Hideout#Modules|Workbench level 2]]</big><br/>2 hours<hr/>After completing [[Therapist]]'s task<br/>[[Shortage]]<br/><br/>[[File:Generator Portrait.png|Electricity]] required during the entire process
!<big>→</big>
![[File:MS2000 Marker icon.png|link=MS2000 Marker]] x1<br/>[[MS2000 Marker]]
|}

@page Barter trades
'''Barter trades''' with the [[Traders]]. (Sample page, not the real trades.)

==List of Trades==
===Prapor===
{| class="wikitable mw-collapsible" style="text-align: center;" sortable" width: auto;"
|+ class="nowrap" |
!style="width:Auto;"|Trade
!colspan =3 style="width:Auto;"| Loyalty Requirement
!style="width:Auto;"|Item
|-
![[File:MS2000 Marker icon.png|link=MS2000 Marker]] x2<br/>[[MS2000 Marker]]
!<big>→</big>
![[File:Prapor 1 icon.png|link=Prapor]]<br/>[[Prapor|Prapor LL1]]
!<big>→</big>
![[File:MP-133 icon.png|link=MP-133 12ga pump-action shotgun]]
[[MP-133 12ga pump-action shotgun]]
|}

===Therapist===
{| class="wikitable mw-collapsible" style="text-align: center;" sortable" width: auto;"
|+ class="nowrap" |
!style="width:Auto;"|Trade
!colspan =3 style="width:Auto;"| Loyalty Requirement
!style="width:Auto;"|Item
|-
![[File:EFT Salewa-First-Aid-Kit Icon 2.png|link=Salewa first aid kit]] x1<br/>[[Salewa first aid kit]]
!<big>→</big>
![[File:Therapist 2 icon.png|link=Therapist]]<br/>[[Therapist|Therapist LL2]]<br/>After completing her task<br/>[[Shortage]]
!<big>→</big>
![[File:Gas analyzer icon.png|link=Gas analyzer]]
[[Gas analyzer]]
|}

@page Map:Customs
{"mapImage":"Customs Interactive Map Base.png","pageCategories":["Interactive Maps"],"coordinateOrder":"xy","mapBounds":[[0,0],[4097,2142]],"origin":"bottom-left","useMarkerClustering":false,"categories":[{"id":"1","listId":1,"name":"PMC","color":"#fa005a","icon":"File:Interactive map extract icon.png"},{"id":"2","listId":2,"name":"Scav","color":"#fa005a","icon":"File:Interactive map scav extract.png"},{"id":"3","listId":3,"name":"Transit","color":"#fa005a","icon":"File:Interactive map pmc extract.png"},{"id":"4","listId":4,"name":"PMC","color":"#fa005a","icon":"File:Interactive map PMC Spawn icon.png"},{"id":"7","listId":7,"name":"Boss","color":"#fa005a","icon":"File:Interactive map boss spawn.png"},{"id":"11","listId":11,"name":"Locked","color":"#fa005a","icon":"File:Interactive map locked door icon.png"},{"id":"12","listId":12,"name":"Key Spawn","color":"#fa005a","icon":"File:Interactive map key icon.png"},{"id":"15","listId":15,"name":"Cache","color":"#fa005a","icon":"File:Interactive map stash icon.png"},{"id":"25","listId":25,"name":"Sports Bag","color":"#fa005a","icon":"File:Interactive map sportbag icon.png"}],"markers":[{"categoryId":"1","position":[185,1588],"popup":{"title":"ZB-1011","description":"[[File:ZB-1011.png|center|265px]]","link":{"url":"","label":""}},"id":"1"},{"categoryId":"1","position":[1650,1940],"popup":{"title":"Crossroads","description":"","link":{"url":"","label":""}},"id":"2"},{"categoryId":"2","position":[1660,1940],"popup":{"title":"Crossroads","description":"","link":{"url":"","label":""}},"id":"3"},{"categoryId":"2","position":[3530,620],"popup":{"title":"Railroad to Tarkov","description":"","link":{"url":"","label":""}},"id":"4"},{"categoryId":"3","position":[1306,339],"popup":{"title":"Transit to Factory","description":"Only available 1 min after raid start\n[[File:CustomsTransitToFactory.png|center|265px]]","link":{"url":"","label":""}},"id":"5"},{"categoryId":"4","position":[2713,586.5],"popup":{"title":"PMC Spawn","description":"","link":{"url":"","label":""}},"id":"6"},{"categoryId":"7","position":[1920,600],"popup":{"title":"Reshala Boss Spawn","description":"[[Reshala]]","link":{"url":"","label":""}},"id":"7"},{"categoryId":"11","position":[2296,1059],"popup":{"title":"Tanker Truck","description":"Requires: [[Machinery key]]","link":{"url":"","label":""}},"id":"8"},{"categoryId":"11","position":[2240,682],"popup":{"title":"Dorm Room 114","description":"Requires: [[Dorm room 114 key]]","link":{"url":"","label":""}},"id":"9"},{"categoryId":"12","position":[3529,425],"popup":{"title":"Machinery Key","description":"[[Machinery key]]</br>Inside the Yellow Jacket","link":{"url":"","label":""}},"id":"10"},{"categoryId":"15","position":[2837,777],"popup":{"title":"Ground Cache","description":"[[File:CustomsIMSouthPipesCache.png|center|265px]]","link":{"url":"","label":""}},"id":"11"},{"categoryId":"25","position":[3665,734],"popup":{"title":"Sports Bag","description":"","link":{"url":"","label":""}},"id":"12"}]}

@page Infected Factory
@categories Event content, Historical content, Locations
{{Historical content}}
{{Infobox location
|enemies            =Infected
|players            =4-6
|duration           =15 minutes
}}

'''{{PAGENAME}}''' was a [[Map of Tarkov|location]] in ''[[Escape from Tarkov]]''.

==Extractions==
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Extraction
!Name
!Faction
|-
![[File:Infected Factory Gate 0.png|240px]]
! style="text-align: left;" |Gate 0
|All
|}
`;
