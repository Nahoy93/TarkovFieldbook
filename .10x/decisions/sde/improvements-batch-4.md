# Improvements, step 4: the map

Step 4 of the seven the owner approved on 13 Dec 2026 (see `improvements-batch-1.md`): K3a, K7, K4, K6, K9, K3b. The first part needed no outside source and is in a pull request; the rest (the cultist circles of K4, K6, K9 and K3b) needed a look at the wiki first, and K6 and K3b are built (parts 2 and 3 below). The owner allowed one temporary run in CI for it ("Wikin, TarkovMonitor och id", 13 Dec 2026), because the sandbox gets 403 from the wiki. It ran on 14 Dec 2026, and the owner was told what it read.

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

## Part 2: what you need on the map (K6)

Built on top of step 7's second part (`items.json`, F10), on branch `step-4b`, for the second pull request of step 4.

- **K6 Containers that may hold what you need** (`src/map/loot.ts`, the map page):
  - An item page's "Location" names container types ("Sport bag", "Dead Scav", "Buried barrel cache"); the interactive maps name their containers and caches. `placeKey` makes one key of both: the container type of `boxType`, lower case, with the few names the two write differently made one (sports bag, PC, suitcase, barrel cache).
  - `markerPlaces` gives a marker's keys. Interchange's caches say not which kind they are, so they count as both barrel and ground caches.
  - The needs are those for the next steps (`m.needsNext`): open quests and the next hideout levels, without money. Each item counts once per place.
  - "Behövs" in the layer presets shows quests, the containers of the types that may hold something needed, and the caches. The layer panel's types say how many needed items each may hold, and "Det du behöver" chooses those types.
  - A container's or cache's card lists up to 8 needed items it may hold, with what is left to find, each a link to the item.
  - In the panel's items tab, an item whose places are on this map has a button: it shows only those types and the caches, and the map flies to them.
- **The map's view follows the panel** (`src/pages/LMap.tsx`): the map may be pulled up above the panel as far as the panel reaches. The bounds were set once, when the map opened with the phone's panel folded, so a fly to places low on the map (a quest's too) left them under the opened panel. They are set again when the panel opens or closes, and a fly never zooms out past the whole map.
- **The map's buttons on a phone** (`src/styles/more.css`): above an open panel they stand in two columns, the view's beside the tools'. With the position button (step 5) the column covered the panel's fold button on a 390 by 664 screen.

## Part 2: deviations, trade-offs and risks

- An item page says where an item can be found, not how often. A container that "may hold" something is a hint, and the card says "Kan innehålla".
- Places named only in words ("on the shelves in the bunker") have no marker and are not shown. Items whose pages name no place are not shown either.
- A container type that the item pages and the maps write differently, and that `SAME` does not know, is not matched. The map then shows fewer places, never wrong ones.
- The main chunk is 590 kB (186 kB gzip), up from 586 kB in step 7's second part.
- Tests: 336 (332 before): `src/map/loot.test.ts` and an app test that shows the containers with a needed item, opens one, and shows one item's places from the items tab.
- Checked on the saved real data in a browser:
  - desktop, Customs: "Behövs" shows 16 of 20 container types; a container's card lists what it may hold; an item's button shows its places and flies to them;
  - phone (390 by 664), Reserve and Customs: the item's places above the open panel, the buttons in two columns, the map sliding back when the panel folds.

## Part 3: more guide places (K3b)

Built on top of part 2, on branch `step-4b`, for the same pull request. The proposal was a tool that proposes places from the wiki's guide text and pictures, approved in a simple view. The research showed the gap is less missing places than links: of the 460 pairs of an objective that sends you to a place and a map in the saved real data, 79 had only the quest's other pins (a key's door, for the quest as a whole) and 230 only a guide's place that could be for several objectives.

- **Places approved by hand** (`scripts/data/objective-places.json`, `scripts/data/objective-places.ts`, `applyPlaces` in `buildMapData`):
  - By quest id, the places approved by hand, each with the objectives it is for (by their text on the wiki, loosely) and why.
  - A place without a radius is a pin's: the pin within 40 map units (`NEAR`) is linked to its objectives, over the link the words gave. A place with a radius was added where no pin was, with a name and the guide picture that shows it, and becomes a pin.
  - A pin for several objectives keeps them (`QuestPin.objectives`): each objective in the panel shows it, its card says "Platsen hör till alla de här målen" and offers each, and it is done once all are ticked (`pinObjectives`, `pinChoices`, `linkPins` in `src/map/quests.ts`).
  - The data step warns about approvals whose quest or objective the wiki no longer has as written, or whose pin moved more than 40 units or went (`placesCheck`, `placesWarnings`), and leaves those out.
- **The proposals and the review view** (`scripts/guide-places/proposals.ts`, `review.ts`, `review.html`; `npm run places:review`, after `npm run data`):
  - For each quest and map where an objective that sends you to a place has no place of its own: its objectives and their state (own, shared, offered by a guide's place, none), the map with the numbered pins, and the guide's pictures, one at a time beside the map.
  - Each pin says what it is for now and what the words propose: the objectives that share the most words with its name, its picture's caption and section, and the captions that name it. A guide's place with no words in common proposes what it offers.
  - Ticking objectives and writing why saves the pin as approved; a click on the map adds a place. Unticking an approved pin removes the approval. Edits are kept while another quest is open.
  - The server answers only at `localhost:5199` or `127.0.0.1:5199` (not to another host name pointed at the computer), takes saves only from its own page, checks each save (objectives, a why, the map, a known quest) and writes only the file.
- **The first review, 14 Dec 2026, from the text alone** (the objectives, the pins' names and the captions; the sandbox cannot load the pictures): 57 places for 43 quests, 28 of them shared by several objectives. It also undid two wrong links of K3a: a picture with several places whose guide section names one objective (Inventory Files, Shooting Cans) now has them shared.
- Effect on the 460 pairs: a place of its own 146 → 156, shared 0 → 47, offered by a guide's place 230 → 222, only the quest's other pins 79 → 30, nothing to show 5 → 5. The view leaves 99 quests on a map to review (247 with the others), mostly where the guide's pictures decide.

## Part 3: deviations, trade-offs and risks

- Not a tool that finds new places in the pictures: the places were there (the guide places of 29 Nov 2026 and the wiki's markers); what was missing was which objective each is for. The view adds a place by hand where one is missing.
- The first 57 approvals are only as good as the words they came from. Those that need the pictures are left for the owner's review in the view, on a computer that can load the wiki.
- An approval of a pin is found again by its position. A wiki edit that moves a door or a key more than 40 units drops the approval, with a warning, until it is approved again.
- A place added within 40 units of a pin becomes that pin's approval (the view says so).
- Objectives are kept by their text: a wiki edit of an objective's words drops the approval, with a warning, rather than linking the wrong objective.
- The view is a page in plain JavaScript served by Node, with no tests of its own in a browser; its saving rules (`savePlaces`, `isSaved`) and the cases (`reviewCases`, `propose`) are tested.
- Tests: 354 (336 before): `scripts/data/objective-places.test.ts`, `scripts/guide-places/proposals.test.ts` and `review.test.ts`, places in `build-maps.test.ts` and `checks.test.ts`, shared places in `src/map/quests.test.ts`, and an app test of a place shared by two objectives.
- Checked with the saved real data in a browser (wiki pictures blocked): the list and its filters, a pin linked again with a why and saved, the proposal's button, a place added and removed, a save with a place added, edits kept across quests, the warnings, and the refusals (another host name, another site, a save without a why or for an unknown quest).
