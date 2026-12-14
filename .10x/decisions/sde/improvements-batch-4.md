# Improvements, step 4: the map

Step 4 of the seven the owner approved on 13 Dec 2026 (see `improvements-batch-1.md`): K3a, K7, K4, K6, K9, K3b. This part needs no outside source and is built. The rest (the cultist circles of K4, K6, K9 and K3b) needs a look at the wiki first. The owner allowed one temporary run in CI for it ("Wikin, TarkovMonitor och id", 13 Dec 2026), because the sandbox gets 403 from the wiki. It runs once step 2 is merged, and the owner is told what it read.

## What was built

- **K3a The guides' places linked to their objectives** (`linkPins`, `pinChoices`, `pinDone` and `objectiveOn` in `src/map/quests.ts`):
  - A place a guide picture marks belongs to an objective that sends you to a place (visit, mark, plant, find a quest item) on that map.
  - It is linked when only one such objective is on the map, or when the picture's caption and guide section share more words with one objective than with any other. Words that say nothing ("marked", "location", the map's own name) do not count.
  - In the real data (12 Dec 2026) 146 of 462 such objectives get a place, 21 before.
  - The map's card says which objective a place is for ("Mål 1 av 2") and ticks it. A place that could be for several objectives offers them all and is done once they all are.
  - In the panel each objective with places has a button that shows them on the map.
- **K7 A filter per container type** (`boxType` in `src/map/layers.ts`, the layer panel in `src/pages/MapPage.tsx`):
  - The containers layer lists its types, the most common first, with a count each. Choosing some shows only those. "Alla" shows them all again.
  - A type is the wiki's title without the details in brackets. Titles the wiki writes several ways ("Weapon box (6x2)", "Weapon Box (4x4)") get one name, and stationary weapons are one type.
- **K4 in part: a layer each for cultists, raiders and snipers** (`LAYERS` in `src/map/layers.ts`):
  - The "Cultists and raiders" layer mixed three kinds of enemies. Cultists keep their layer and glyph.
  - Raiders, Rogues and Black Division get a helmet in the bosses' red. Sniper Scavs and RUAF snipers get a crosshair in the Scavs' yellow.
  - All three start hidden, as the old layer did.

## What the wiki research found (14 Dec 2026)

The first read ran once in Actions (run 49213010107) and was removed from the branch again; its results are in the project's files (`granskning/backup/research/results/`).

- **K9 a newer Customs picture: no change.** The picture the wiki's interactive map uses (`Customs Interactive Map Base.png`) was uploaded on 23 Jun 2024 and has no newer version; the wiki's markers are placed on it. The wiki's other Customs pictures (a tactical map from 2025, pictures of single areas) are not placed against the markers.
- **K4 cultist circles:** the interactive maps have a "Cultists" category (where they appear) on Customs, Woods, Shoreline, Ground Zero and Factory, but no category or page for cultist circles. The wiki has newer pictures that mark cultists on a map (`CustomsCultistMap.png`, Aug 2026). A second read (the Cultists page and those pictures) decides whether the circles come from the wiki or are placed by hand.
- **K6 items on the map:** loot markers exist on a few maps only. Quest items' places come from the guide places (K3a, K3b), and where items are found from the item pages (F10, step 7).
- **K3b:** unchanged; the guide pictures are the source, as before.

These follow in a second pull request for step 4.

## Deviations, trade-offs and risks

- K3a links by words, so it can pick the wrong objective. It links only when one objective wins clearly, and leaves the rest offering every choice. Tests cover the clear cases (one objective, a caption that names a place) and the unclear ones.
- K3a only helps quests whose guides have pictures with places. Quests like Pyramid Scheme (11 objectives, 1 place) stay as they are until K3b.
- K7's chosen types are not remembered between visits. A type the wiki names in a new way shows up as a new type until `BOX_TYPES` learns it.
- The main chunk is 533 kB (168 kB gzip), up from 528 kB in step 3.
- Tests: 262 (251 in step 3): `src/map/quests.test.ts`, `src/map/layers.test.ts` and an app test that ticks an objective from the map and filters the containers.
- Checked on the saved real data in a browser (desktop):
  - Search Mission's places on Woods, from the objective's button;
  - Fuel Crisis's places on Interchange, where the card offers each objective;
  - the containers' types on Streets, showing only PCs and toolboxes.
- The three new glyphs were drawn and looked at on their own. The enemy layers were not opened on a real map in a browser.
