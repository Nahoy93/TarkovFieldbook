# Quest requirements: a check against the wiki, and what was missing

Asked 29 Nov 2026: "Ta även en kolla så alla krav för quests är rätt" (with a second look at the maps, see `quest-map.md`).

## The check

- An independent reading of every quest page in the CI recording of 28 Nov 2026 (scratch Python, not the app's parser): the infobox's previous quests with Accept/Fail and "or", the PMC level per mode, the loyalty tier and its counter, and every line of the Requirements section (level, loyalty, Scav karma, faction, edition, story conditions, "Complete the quests:" lists). Compared with `public/data/{pvp,pve}.json` for all 490 quests: level, faction, tier, counter, previous quests and their status, either-or quests, loyalty and reputation, notes. No difference.
- "Leads to" against "previous" on every page: 4 differences, all through a quest in between; nothing to fix.
- A playthrough at level 79 with every trader at LL4, round by round (each round marks done what the last one opened, a second run fails what other quests need failed): every quest opens in some round, as available or, for 10 story-bound quests, as maybe. No quest is left unreachable.
- What the quest pages do not say, and the app therefore missed, is below.

## What was built

- **Traders that a quest opens**: the trader pages say "To get access to Jaeger you need to complete the quest [[Introduction]]" (Ref: Easy Money - Part 1; BTR Driver: accept A Helping Hand). `parseTrader` reads it (`WikiTrader.unlock`), and a reward "Unlocks [[Jaeger]] as trader" counts too when the page says nothing. The build gives each quest of such a trader a requirement on the opening quest, unless the quest already needs it through its own requirements or through every one of its either-or quests (`needed` in `build.ts` works out, per quest, which quests must be done and which at least accepted). Live: 44 Jaeger quests need Introduction done, 3 BTR Driver quests need A Helping Hand accepted (in the seasonal mode 45 and 4); Ref's quests all come after Easy Money - Part 1 already. Before, Acquaintance, All This Filth, Rough Tarkov and Honest Review were open at level 1.
- **Rewards**: "Unlocks [[Jaeger]] as trader" is now a trader reward ("Låser upp handlaren Jaeger"), not an English line.
- **Choices**: quests whose `{{Multiple choice}}` notes name each other are a choice (`Task.exclusive`; a note that names a quest whose note does not name it back is no choice, as in Project of the Century (Finale)). Once one is marked done, the others are locked with the reason `chosen` (`computeTaskStates`), leave the map and their items leave the item lists (`isChosenAway`, `questNeeds`). The quest card shows "Antingen detta eller X" (red once X is done). Live: 6 choices in PvP (Sadist or A Difficult Choice, One Less Loose End or A Healthy Alternative, Between Two Fires / Decisions, Decisions / Surprise Gift, Big Customer / Out of Curiosity / Chemical - Part 4, Choose Your Friends Wisely or The Price of Independence, Cut Down to the Root or Preserve a Valuable Piece), 7 in the seasonal mode.
- **Waits**: "[[Key Partner]] (+6hr)" in the infobox is the wait after the previous quest (`WikiQuest.previousDelay`, `TaskRequirement.delay` in minutes). The card shows it in the requirement chip ("Hindsight 20/20 (klar, +6 h)"); it does not lock the quest. Live: 18 quests (20 in the seasonal mode).
- **Maybe quests on the map**: quests that wait for something the app cannot check (a story chapter, a decoded DSP) were never listed on the map, so the pins of three of them (Make Amends - Security, To the Light - Trust but Verify, A Wedge Between Us) could not be seen. The map's list now has them under "N kanske aktiva", and their pins show while one is chosen. The counts on the map chips and the raid line stay the active quests.

## Deviations, trade-offs and risks

- Prapor, Skier, Peacekeeper and Mechanic open through the story chapter Tour, which the app cannot follow: their first quests still show as available at level 1, as before.
- Scav karma and other reputation requirements are still not tracked (they show as unverified chips, as decided in phase 1), so Fence's Compensation for Damage quests and Establish Contact show as available at level 1. Editions too ("players know theirs").
- Waits are shown, not counted: a quest shows as available as soon as the quest before it is marked done.
- Progress saved before this change: a player who marked Jaeger quests done but never Introduction now sees Jaeger's other quests locked by Introduction; "Klar, med alla tidigare" on such a quest marks it.
