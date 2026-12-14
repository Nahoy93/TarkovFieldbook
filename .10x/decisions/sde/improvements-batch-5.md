# Improvements, step 5: the log and the screenshots

Step 5 of the seven the owner approved on 13 Dec 2026 (see `improvements-batch-1.md`): F2 (which map and raid the log says the player is in) and F3 (the player's position on the map, from a screenshot). F3 is built on top of step 6. F2 waits for a session folder (`log_…`) from the owner's own game, asked for on 14 Dec 2026, so that its log lines can be checked before the app reads them.

The owner allowed reading tarkov.dev's extract positions once (14 Dec 2026, "Ja, en gång"). They were read once, in a temporary GitHub Actions run of this repository (json.tarkov.dev: 17 maps, 162 extracts), kept in the project's files, and are not read again.

## What was built (F3)

- **The positions on the pictures** (`scripts/data/map-positions.json`):
  - Per map, a similarity transform, mirrored where needed, from the game's x and z (metres) to the wiki's interactive map picture (pixels): `x' = flip ? −x : x; px = a·x' − b·z + tx; py = b·x' + a·z + ty`.
  - Fitted from tarkov.dev's extract positions matched by name with the wiki's extract markers: RANSAC with a 15 m tolerance, then least squares over the extracts that agree.
  - 10 maps, with the extracts used and the root mean square distance at them: Customs (12, 8.2 m), Factory (4, 1.2 m), Ground Zero (5, 1.6 m), Interchange (3, 6.2 m), Lighthouse (9, 7.2 m), Reserve (8, 6.3 m), Shoreline (8, 8.8 m), Streets (15, 5.7 m), The Lab (4, 5.7 m), Woods (17, 6.3 m). Icebreaker, Terminal and The Labyrinth had too few extracts that agree, and show no position.
  - Each map keeps the picture file name and size it was made for. The data step (`addPositions` in `scripts/data/build-maps.ts`) adds `position` to a map's plan in `maps.json` only when the wiki still uses that picture at that size, and warns "Map pictures changed" otherwise. The sample Customs uses the same picture, so the sample data gets it too.
- **Reading a screenshot's name** (`src/map/position.ts`):
  - `parseShot` reads "2026-12-14[20-15]_x, y, z_qx, qy, qz, qw_… (n).png". The spaces after the commas and the part after the rotation are optional; png, jpg and bmp count; other files are left alone.
  - `placeShot` puts it on the plan's picture, or nowhere when the point falls outside it (another map). `headingOn` turns the rotation (Unity: forward is +z) into an angle on the picture.
  - `newestShot` picks the newest by the time in the name, then by the number in brackets.
- **Following the Screenshots folder** (`src/app/shots.ts`, `src/app/logsFolder.ts`):
  - `followShots` uses the folder remembered in IndexedDB (key `shots`, next to `logs`), asking the browser's permission again, or the folder picker (`id: 'tarkov-screenshots'`, starting in Documents). A refused permission makes the next click open the picker.
  - It lists the file names every 3 seconds and when the page gets the focus back; it never opens a picture. A screenshot from before the start is shown when it is at most 30 minutes old.
  - `canFollow` and `pickFolder` moved to `logsFolder.ts`, which the log reader shares; `logs.ts` re-exports `canFollow`.
- **On the map** (`src/pages/MapPage.tsx`, `src/pages/LMap.tsx`):
  - A "Din position" button (a location arrow) in the map's tools, on a computer with Chrome or Edge and a map with a position. While it follows, the button shows on every map, so it can be turned off anywhere.
  - The player is a white dot with a fading beam where they look, above every marker and not clickable. A new screenshot pans the map to them, in the part of the screen the panel leaves free (at the whole-map zoom the map cannot move up or down).
  - A status at the top (under the raid bar in raid mode): "Ta en skärmdump i spelet (Print Screen), så visas du här", "Du, enligt skärmdumpen från 05:12", "Skärmdumpen från … är inte tagen på Customs", "Terminal kan inte visa din position än", or, for a folder without screenshots, where the game saves them and a "Välj mapp" button; and a button to stop.

## Deviations, trade-offs and risks

- The map is not chosen from the screenshot, as the name has no map. The player opens the map they play on; a screenshot whose point lies outside the picture says so. A point from another map that happens to fall on this picture is shown in the wrong place. F2 could choose the map from the log later.
- The accuracy is the transform's: at the extracts it was made from, 1 to 9 m on average; elsewhere it can be more, mostly far from the extracts. Height is not used: on maps with floors (Interchange, the Lab, Reserve's bunkers) the point is where that spot lies on the picture.
- The rotation's order (x, y, z, w) and the forward vector follow Unity's conventions. The direction has not been checked against a real screenshot taken with a known view; the owner was asked for a screenshot's name.
- The name format comes from the community's tools, not yet from the owner's own files.
- Only Chrome and Edge on a computer can read a folder. Firefox, Safari and phones show no button.
- The main chunk is 576 kB (182 kB gzip), up from 571 kB in step 6: the texts, the status and the folder follower.

## Checks

- Tests: 314 (302 in step 6):
  - the name, the transform, the direction, placing and the newest screenshot (`src/map/position.test.ts`);
  - `addPositions`, and two Customs extracts against the wiki's markers (`scripts/data/build-maps.test.ts`);
  - following a stand-in folder with fake timers (`src/app/shots.test.ts`);
  - an app test that follows a folder on Customs, shows the player, says when a screenshot is from another map, and stops.
- In Chromium, on a build with the saved real data (the wiki's pictures are blocked in the sandbox) and a stand-in folder:
  - on each of the 10 maps, a screenshot named after one of its extracts put the player 1.0 to 12.8 m from the wiki's marker for that extract, drawn where the transform says (within 9 picture pixels, measured against the markers around it);
  - Terminal said it cannot show the position; stopping removed the status and the dot; no console errors;
  - the beam is visible on a dark and on a light background.
- Lint (the 7 accepted warnings), type check and build pass.
