# Places marked in the guides' map pictures

Many quest guides on the wiki have a map picture with the place marked in red ("Truck location marked on map"). The wiki's interactive maps have no quest markers, so `scripts/data/guide-places.json` gives those marked places on the interactive maps, and `scripts/data/build-maps.ts` (`markedPins`) pins them for the quests whose guide shows the picture. The app shows such a pin with a camera, a dashed ring for the marked area, and a button that opens the picture.

The file is made by hand now and then with the scripts here, not by the daily data build: matching the pictures takes about ten minutes, and the places are checked by eye before they go in.

## Steps

Run from the repository root, after `npm run data` (step 1 reads `public/data`). Steps 2 to 5 need Python 3.12 or later with `pip install opencv-python-headless==5.1.0.95 numpy`, and step 2 needs the wiki's image server.

1. `node scripts/guide-places/candidates.ts out/candidates.json` picks the guide pictures that look like a marked map (the file name or the caption says map or marked) and the maps each may show: the map the file name names, else the map of the guide's subsection, else the quest's maps.
2. `python scripts/guide-places/match.py out/candidates.json out/matched` downloads the pictures and the base picture of each interactive map (at 4096 px), and matches each picture with its maps: SIFT features, then a RANSAC similarity transform (shift, turn and scale), kept with 40 or more agreeing features. The guide maps are mostly older versions of the same drawings, so a match is usually exact.
3. `python scripts/guide-places/read_marks.py out/matched out/marks.json out/sheets` reads the red rings and outlines that the base map does not have (also with a label or leader line joined to them) and places them on the map. Arrows, lines, dots, text, zones and legends are left out. Each place gets how well the picture and the map agree around it, and the review sheets show them side by side, the least agreeing first.
4. Look through the sheets and list the wrong places in `review.json` (all of a picture's places or their numbers, with why).
5. `python scripts/guide-places/export.py out/marks.json scripts/guide-places/review.json scripts/data/guide-places.json` writes the file. A picture is found by its file name, so a picture the wiki replaces under the same name keeps its places until the next run.

## The run of 29 November 2026

332 candidate pictures; 224 matched a map (Lighthouse 33 of 35, Shoreline 34 of 38, Streets 51 of 61, Woods 32 of 45, but Customs 7 of 42 and Interchange 7 of 22, whose guide maps are drawn differently). 207 places were read in 137 pictures; the review dropped 8 (the Labyrinth's rooms look alike and matched wrongly, a picture matched to the wrong part of its map, and letters of red labels), which leaves 199 places in 133 pictures for 125 quests.
