# ADR-004: A location the wiki has no interactive map of gets a map made by hand from the wiki's own picture

**Status:** Accepted (the owner chose "Gör en karta med nålar" on a card, 1 Jan 2027, over showing the picture as it is, which was recommended, and over waiting for the wiki's map).
**Date:** 2027-01-01
**Feature:** patch-1-4-update
**Author:** 10x-Team (Architect + Staff Engineer)

## Context

Patch 1.4 (26 Dec 2026) added the location End of the Line. The wiki has no interactive map of it (no "Map:" page). Its page shows one picture under "Maps": the game's own floor plan of the research centre, with a code drawn on every room (T1 Checkpoint, G1 Lobby, R8 Operating room) and a legend. The guides of two of its six quests name rooms by those codes.

Until now a map in the app (`MapPlan` in `maps.json`) came from an interactive map of the wiki and from nothing else: its picture, its size and its markers. A location without one showed a sentence and no picture. Everything placed by hand so far (guide places, approved places, caches, cultists, positions) sits on an interactive map's picture and is tied to it by the picture's file name and size.

All game data comes from the wiki alone (the owner, 28 Nov 2026), and the nightly data step runs with nobody watching: what is made by hand must never show on a picture it was not made for.

## Decision

**The map is data, made by hand.** `scripts/data/hand-maps.json` has, by map id: the picture (its file name on the wiki), the upload it was made for (the stamp in the picture's address, `cb=`), the picture's size in pixels, the day it was made, a note on what the picture shows, and by quest the places set by hand: x, y and a radius in the picture's pixels, a name, the objectives they are for (by their text on the wiki), the guide picture that shows the place, and why.

**The data step uses it only while it fits** (`scripts/data/hand-maps.ts`, called from `buildMapData`). A location gets the plan made by hand when all of these hold: the wiki's interactive map gives no plan for it; the location's page still shows the picture under "Maps"; and the picture's address still carries the same upload stamp. The plan has the picture, the size from the file and no markers. Its places go to their quests through `applyPlaces`, like the places approved by hand, and only while the plan is in use: they are kept in the map's own file, not in `objective-places.json`, so they can never land on another picture.

**The plan says what it is.** `MapPlan.hand` carries the picture's heading on the wiki's page, the day and the note, and such a plan has no link to an interactive map (`MapPlan.wiki` is left out). The app says beside the map that the wiki has no interactive map of the location, which picture this is and that the places were set by hand, and the settings list it with the other data written by hand.

**When the wiki catches up, the wiki wins, by itself.** The night the wiki has an interactive map, the app shows that one; the map made by hand and its places are left out, and the deploy warns that they are no longer used. The same happens when the picture is replaced or removed; the map view then shows the page's own picture, without places, until the map is made again.

**What such a map does not have:** markers, caches, cultists, and the player's position from a screenshot (there is no transform for the picture).

## Alternatives Considered

| Alternative | Pros | Cons | Why Not |
|-------------|------|------|---------|
| Show the picture as it is in the map view, enlarged on a click, with no places | A few lines; nothing to keep by hand; nothing to redo | No pins, so the quests' places are only in the guides' pictures | Recommended to the owner, who chose the map with pins |
| Wait for the wiki's interactive map | Nothing to build | Nothing to see on the new map for weeks or months | Not chosen by the owner |
| Put the places in `objective-places.json` and add the picture as one more plan | No new file | The day the wiki has its own map the places would show on it, in the wrong units, with no warning | Wrong data shown by itself is the one thing the nightly step must not do |
| Tie the map to the picture by file name and size, like the positions and the cultists' areas | The same rule everywhere | The size of a plain picture is not read today: it would take another property for every one of the wiki's pictures the step resolves | The upload stamp is already in the address, and it also catches a new upload of the same size |
| Draw a map of our own from the floor plan | Could show the other floors too | Not the wiki's data; nothing to check it against | The wiki is the only source |

## Consequences

### Positive
- End of the Line is a zoomable map like the others, with pins on the rooms its quests send the player to, linked to their objectives.
- A new location after the next patch can get the same with one entry in a file.
- Nothing made by hand outlives the picture it was made for: the tie is checked every night.

### Negative
- Hand work, to be done again: once when the wiki has its interactive map (the places move to its units, through the guide places), and whenever the wiki replaces the picture.
- The floor plan is drawn at an angle and shows one floor. A pin marks a room, not a spot in it, and the train station, the extractions and the transit are not on it; three of the six quests play out there and get no pin.
- `MapPlan.wiki` is optional from now on, and a plan can be without markers.
- The picture is not saved for use without a network: the service worker saves map pictures by the interactive maps' file names. Offline, this map shows its pins without a background.

### Risks
- **An editor uploads the picture anew without changing the drawing**: the map drops out until a person has looked. Mitigation: the deploy warns, the app shows the picture itself meanwhile, and making it again is changing one stamp after a look.
- **A room is read wrong from the drawing** (the closet "between B3 and R8" has no code of its own). Mitigation: every place carries why it is where it is, and the pin's name is the guide's own words.
- **The wiki's address format changes** and the stamp is no longer in it: the map drops out with the same warning. It fails to the safe side.

## Dependencies
- Depends on the wiki's picture addresses carrying the upload stamp, and on the location page's "Maps" section.
- A later interactive map of the wiki needs no code change: the entry in `hand-maps.json` is then removed by hand.
