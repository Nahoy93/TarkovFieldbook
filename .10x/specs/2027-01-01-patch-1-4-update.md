# The app after patch 1.4: design

**Date:** 1 Jan 2027 · **Feature:** `patch-1-4-update` · **Asked by:** the owner (project thread "Uppdatera appen efter spelets senaste uppdatering"): "Kan du uppdatera appen med allt från den senaste uppdateringen, gäller kartorna också."

The update is patch 1.4.0.0 (26 Dec 2026) with 1.4.0.1 (29 Dec). The wiki is the only source, read through GitHub Actions in this repository with the data step's own client.

## What came by itself

The nightly data step reads everything the wiki has: 507 quests (498 before), Season 2: UNTAR Control, the Christmas event, the new location End of the Line with its boss, extractions and transit, 1,125 items, crafts and trades. It had stopped on 30 and 31 December because the wiki tidied the Battle Pass markers on Factory and Ground Zero, which tripped the guard against a map losing more than 10 % of its markers. The owner approved one run by hand with `allow_drop` (1 Jan 2027); the site has had the patch since.

## What is made by hand, and is in this change

1. **The story** (`src/data/story.ts`): checked against patch 1.4.0.1. The Ticket changed in two places (Fence's assignment on the Savior route, the price of Prapor's letter) and Boreas cannot be started with the poster in the seasonal mode.
2. **Places from the new guide pictures** (`scripts/data/guide-places.json`, `objective-places.json`): 11 new map pictures; 6 get places, 5 mark an extract or transit the quest already has a pin at. The export step can add such a run to the file (`--update`). See `scripts/guide-places/README.md`, "The run of 1 January 2027".
3. **End of the Line as a map.** The wiki has no interactive map of it, only the game's floor plan of the research centre. The owner chose, on a card, a zoomable map of that picture with pins set by hand on the rooms the quests name (over showing the picture as it is, and over waiting). ADR-004 has the decision.

## End of the Line: what the player gets

- The floor plan as a zoomable map, like the others, in the map view, the overview and the search.
- Pins for the two quests whose guides name rooms by the floor plan's codes:
  - The Guiding Hand - Price of Scientific Discovery: the lobby (G1), the checkpoint (T1) and the operating room (R8), where the note to find also lies.
  - Risk Management: the six rooms where the guide shows a server: the server room (P1), the armory (T2), the checkpoint (T1), the closet between the meeting room (B3) and the operating room (R8), the repair workshop (P4) and the meeting room (P3).
- No pins for the other four, and the reason is said to the owner: Junction Station, Strategic Reserve - Reconnaissance and The Guiding Hand - Invitation play out at the train station, which the floor plan does not show; Suspicious Med History's guide names rooms by signs ("Duty Room", "Procedural", "Ward", "Operating Room") that the floor plan's legend does not have.
- A line beside the map (the layers' note and the About tab) that says the wiki has no interactive map yet, which picture this is and that the places were set by hand, with the day; the same day in the settings' list of data written by hand.
- No markers, no position from screenshots.

When the wiki has an interactive map, or replaces the picture, the map made by hand steps aside by itself and the deploy warns (ADR-004). A location with no map at all shows the first picture of its wiki page in the map view, enlarged on a click, with a line that says it has no markers.

## Rules

- A place made by hand is shown only on the upload of the picture it was measured on.
- Every place carries why it is where it is (`why`), for the next person.
- The pins' names are English, like every text from the wiki; the app's own lines are in both languages.

## Tests

- `scripts/data/hand-maps.test.ts`: the plan and its places while the picture fits; nothing of it with an interactive map, a new upload or a picture the page no longer shows; the warnings; and the real file (every place inside the picture, with objectives and a reason, none within reach of another of its quest).
- `src/patch.test.tsx`: the app with a new location: the map made by hand with a quest's pin and its line; and, without one, the wiki's picture in the map view.
- The real data: one run in GitHub Actions that builds the data from the wiki with this change and prints the new pins.

## Not in this change

- The guard that stopped the deploy. A looser rule was proposed to the owner in the doc "Uppdatering 1.4 i appen"; it is built only on a yes.
- The name the game's log gives End of the Line: the Windows app asks the player the first time.
- Saving the floor plan for use without a network (the service worker saves the interactive maps' pictures by their names).
