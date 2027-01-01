# Places marked in the guides' map pictures

Many quest guides on the wiki have a map picture with the place marked ("Truck location marked on map"). The wiki's interactive maps have no quest markers, so `scripts/data/guide-places.json` gives those marked places on the interactive maps, and `scripts/data/build-maps.ts` (`markedPins`) pins them for the quests whose guide shows the picture. The app shows such a pin with a camera, a dashed ring for the marked area, and a button that opens the picture.

The file is made by hand now and then with the scripts here, not by the daily data build: matching the pictures takes about ten minutes, and the places are checked by eye before they go in.

## Steps

Run from the repository root, after `npm run data` (step 1 reads `public/data`). Steps 2 to 5 need Python 3.12 or later with `pip install opencv-python-headless==5.1.0.95 numpy`, and step 2 needs the wiki's image server.

1. `node scripts/guide-places/candidates.ts out/candidates.json` picks the guide pictures that look like a marked map (the file name or the caption says map or marked) and the maps each may show: the map the file name names, else the map of the guide's subsection, else the quest's maps.
2. `python scripts/guide-places/match.py out/candidates.json out/matched` downloads the pictures and the base picture of each interactive map (at 4096 px), and matches each picture with its maps: SIFT features, then a RANSAC similarity transform (shift, turn and scale), kept with 40 or more agreeing features. The guide maps are mostly older versions of the same drawings, so a match is usually exact.
3. `python scripts/guide-places/read_marks.py out/matched out/marks.json out/sheets` reads the red rings and outlines that the base map does not have (also with a label or leader line joined to them) and places them on the map. Arrows, lines, dots, text, zones and legends are left out. Each place gets how well the picture and the map agree around it, and the review sheets show them side by side, the least agreeing first.
4. Look through the sheets and list the wrong places in `review.json` under `drop` (all of a picture's places or their numbers, with why). Under `add`, place by hand, in the map's units (x, y, radius) and with why, what step 3 does not read: marks that are not red rings (boxes, labels, arrows, other colours) on a matched picture; pictures drawn in another style, which do not match, from the landmarks they share with the map (extracts, buildings, roads) or on the map's inset of the same floor; and, where a guide has only a photo, the place its words name. Crops of the base picture with a grid in map units help here (map units are base pixels times the map's width over the base picture's width).
5. `python scripts/guide-places/export.py out/marks.json scripts/guide-places/review.json scripts/data/guide-places.json` writes the file: the places step 3 read, without those dropped, with those added. A picture is found by its file name, so a picture the wiki replaces under the same name keeps its places until the next run.

After a game update only the new pictures need a run: match and read those alone, and give step 5 `--update`. The pictures the file has then keep their places, but for those this run read, which are written anew, and the review's added places are added for pictures the file does not have. `python -m unittest discover -s scripts/guide-places -p "test_*.py"` tests that step.

## The run of 29 November 2026

332 candidate pictures; 224 matched a map (Lighthouse 33 of 35, Shoreline 34 of 38, Streets 51 of 61, Woods 32 of 45, but Customs 7 of 42 and Interchange 7 of 22, whose guide maps are drawn differently). 207 places were read in 137 pictures; the review dropped 8 (the Labyrinth's rooms look alike and matched wrongly, a picture matched to the wrong part of its map, and letters of red labels), which leaves 199 places in 133 pictures for 125 quests.

The review by hand the same day read the sheets again (one more wrong place: the red and white tower of the lighthouse on a Lighthouse map) and added 147 places in 91 pictures: 39 matched pictures whose marks are boxes, labels or arrows, 49 pictures drawn in another style (most of those of Customs, Ground Zero and the Interchange mall), 2 that matched the wrong part of their map, and 1 photo. That makes 345 places in 224 pictures, which pin 195 quests. Of the 254 pairs of an active quest (PvP) and a map where it has a place to go, 249 then had a pin there. The other 5 have no place to show ("Return to the Hideout", "Go to Woods, Lighthouse or Streets of Tarkov"), but for one: the Rodina cinema on Streets of Tarkov in New Paths, which the guide has no picture of and the map no marker for.

## The run of 1 January 2027 (patch 1.4)

A run on the 11 map pictures that the guides of patch 1.4's quests brought (26 to 29 December 2026), with `--update`. All but one matched their map. The places were measured on crops of the matched pictures with a grid in map units.

- 6 pictures got places, 8 in all: the four of Lay the Cable (Interchange and Customs), whose marks are arrows with a big ellipse around the label, so the ellipses read_marks.py read were dropped and the arrows' targets placed by hand; the one of The Guiding Hand - Failed Retreat on Reserve, whose three rings it read right (the two barracks and the transit); and the Shoreline one of The Guiding Hand - The Mark, an arrow, by hand.
- 5 pictures got none, because their mark sits on an extract or transit that the quest already has a pin at (within 60 map units, the distance at which the build leaves a marked place out): the two of No One Walks Away from This Business (the Customs one is drawn in another style and matched nothing; it marks the Trailer Park extract), the Lighthouse and Reserve ones of The Guiding Hand - The Mark, and the Woods transit of The Guiding Hand - Invitation. So did the pictures of November's run that only mark an extract or transit.

That makes 353 places in 230 pictures. `scripts/data/objective-places.json` says which objective each new place is for (Lay the Cable's four; both barracks for both barracks objectives of Failed Retreat, since the guide does not say which is the first; the spruce tree of The Mark on Shoreline).

The same day, a check of the pictures that already had places: of the 218 that the guides show now, the wiki had uploaded one anew since November, `LockedVillaShorelineMap.png` (29 December). Its ring is now a square with a label, which read_marks.py does not read; the place still sits on the same building, so it was kept and added to `review.json` for the next whole run. 6 pictures with places are in no guide any more (by the file's keys: `break the chain woods map.png`, `cast the net ground zero map.png`, `eft taah woods house map.png`, `in the name of humanity stashing location map.png`, `uninvited guests - part 1 map.png` and `viewerfactorylocation.png`): their places are not shown, and the file keeps them until a whole run.

## A map made by hand: End of the Line (1 January 2027)

Patch 1.4 brought the location End of the Line, and the wiki has no interactive map of it yet, so there is no map to place its quests on. Until it has one, `scripts/data/hand-maps.json` holds a map made by hand (`scripts/data/hand-maps.ts`, ADR-004 in `.10x/adrs/`): the picture the wiki shows under "Maps" on the location's page, the game's floor plan of the research centre (`End of the Line Ingame Map.png`, 2048 by 2048 px), is the map, and the quests' places on it are set by hand in the picture's pixels.

The floor plan names its rooms with codes (T1, P4, R8) and a legend. A place is the centre of a room's code on the full-size picture with a radius that covers the room, for the rooms a quest guide names:

- Risk Management: six of the rooms where the guide says the NODE-3 facility server spawns, each with the guide's picture of the spawn: the Server Room (P1), the Armory (T2), the Checkpoint (T1), the Repair Workshop (P4), the Meeting Room (P3), and the closet between the Meeting Room (B3) and the Operating Room (R8). The closet has no code: it is the small room drawn against R8's wall below the code B3, which is less sure than the others.
- The Guiding Hand - Price of Scientific Discovery: the laboratory lobby (G1), the checkpoint (T1) and the operating room (R8), each for the objective that sends you there.

Four quests on the location have no place on it. Junction Station, Strategic Reserve - Reconnaissance and The Guiding Hand - Invitation send you to the train station, which the floor plan does not show. The guide of Suspicious Med History names its rooms by the signs on their doors ("Duty Room", "Procedural", "Ward", "Operating Room"), which the legend does not have, and it does not say that its operating room is R8.

The map has no markers, caches or position from screenshots, and the service worker does not keep its picture for offline use. The data step uses it only while the wiki has no interactive map of the location and its page still shows the same upload of the picture. Otherwise it is left out with a warning in the deploy, which is never stopped by it:

- "Maps made by hand no longer used": the wiki has its own interactive map now. Run the steps above for the quests' guide pictures, place what is left by hand on the wiki's map (`review.json`, or `objective-places.json` for a place with an objective), and remove the entry from `hand-maps.json`.
- "Maps made by hand left out": the picture was uploaded anew or the page dropped it, so the app shows the page's first picture without places. Look at the picture the page has now. If it is the same drawing at the same size, set `uploaded` to its new stamp, the number after `cb=` in the address that `https://escapefromtarkov.fandom.com/api.php?action=query&titles=File:End_of_the_Line_Ingame_Map.png&prop=imageinfo&iiprop=url&format=json` gives. If the drawing changed, measure the rooms again (crops of the picture with a pixel grid help) and set `made`, `width` and `height` too.

`scripts/data/hand-maps.test.ts` checks the file: every place lies inside the picture and has a name, a reason and an objective, and no two places of a quest lie on each other.

## Which objective a place is for: the review view

The map links a guide's place to an objective by its words (`linkPins` in `src/map/quests.ts`). Where the words cannot say, `scripts/data/objective-places.json` does: by quest id, the places approved by hand, each with the objectives it is for (by their text on the wiki) and why. `applyPlaces` in `scripts/data/objective-places.ts` uses them when the data is built.

- A place without a radius is a pin's: the pin within 40 map units of it is linked to its objectives (one, or several that share the place, such as the door of a key the quest needs). If the wiki moves that pin further or removes it, the data step warns ("Approved places that no longer apply") and leaves the approval out.
- A place with a radius was added by hand where no pin was, with a name and the guide picture that shows it.
- An objective the wiki no longer has as written is left out, with the same warning.

To review, run `npm run data`, then `npm run places:review` and open http://localhost:5199. The view lists each quest and map where an objective that sends you to a place has no place of its own ("Visa även de där varje mål har en plats" shows the others too), with:

- the objectives, and whether each has a place of its own, shares one, is offered by a guide's place, or has none;
- the map with the quest's pins, numbered, and the guide's pictures, one at a time beside the map;
- for each pin, what it is for now and what the words propose: the objectives that share the most words with the pin's name, its picture's caption and section, and the captions that name it (`scripts/guide-places/proposals.ts`).

Tick the objectives a pin is for and write why, and Spara keeps it in the file. "Lägg till en plats" adds a place with a click on the map. Unticking every objective of an approved pin removes the approval. Run `npm run data` again to see the result in the app. `npm run places:review -- --list` prints the same cases as text (`--all` with the others too).

The view only answers at http://localhost:5199 (or 127.0.0.1), saves only from its own page, and writes nothing but the file.

## The review of 14 December 2026

The first review was made from the text alone (the objectives, the pins' names and the pictures' captions), since the sandbox it was made in cannot load the wiki's pictures. It approved 57 places for 43 quests: among them Provocation's Kiba Arms doors, saferoom panel and secret container, the three rooms of Reserve Expert (RB-ORB1, RB-ORB3 and RB-OB), room 303 for both objectives of Golden Swag, and the old champion's hideout on Customs for three quests. It also undid two wrong links of the words: pictures with several places whose guide section names one objective (Inventory Files, Shooting Cans) are now shared by all their objectives.

Of the 460 pairs of an objective that sends you to a place and a map in the saved real data (December 2026), those with a place of their own went from 146 to 156, those that share one from 0 to 47, those a guide's place offers from 230 to 222, and those with only the quest's other pins (a key's door, for the quest as a whole) from 79 to 30; 5 have nothing to show. That leaves 99 quests on a map for the view, mostly those whose guide pictures decide.
