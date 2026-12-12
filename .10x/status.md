# Status

## Current phase

The redesign (see `.10x/decisions/sde/redesign.md`): the whole app in the design of the clickable prototype the owner approved on 12 Dec 2026, in a pull request for the owner to merge. Before it: phase 3, our own interactive maps with the active quests' places, on `main` and live.

## Tasks

| Task | Owner | Status |
| --- | --- | --- |
| Phase 0: foundation (scaffold, data script, logic, i18n, themes, CI, Pages) | SDE | Done, live |
| Phase 1: trader loyalty levels and the "maybe" list | SDE | Done, live |
| Phase 2: events, seasonal mode, game data from the wiki alone | SDE | Done, live |
| Delete the leftover remote branches `research/wiki-only`, `research/live-data`, `research/wiki-events-maps` (the sandbox gets 403) | Owner | Asked |
| Phase 3: interactive maps (Leaflet, the wiki's map pictures and markers, pins and guide pictures for active quests) | SDE | Done, live |
| More quest places from the wiki's "marked on map" pictures (registration against the base map in GitHub Actions) | SDE | Done, live: 199 places checked by eye for 125 quests (`scripts/data/guide-places.json`) |
| Review that the maps show every active quest's places, and fix what is wrong (doors, transits, enemy spawns, guide sections, 147 places by hand) | SDE | Done, live: 249 of 254 quest-map pairs have a pin (161 before) |
| Second look at the maps and all quest markers (13 locations, extracts and transits; a browser sweep of every quest on every map), and a check of all quest requirements against the wiki (traders opened by a quest, choices, waits, maybe quests on the map) | SDE | Done, on main (30 Nov 2026) |
| Sort the quest list, and make texts easier to read | SDE | Done, live (#2) |
| A pin for the Rodina cinema in New Paths (no wiki picture or marker; would need a place by hand from the map's label) | SDE | Only if the owner wants it |
| Refresh the guide places now and then (`scripts/guide-places/README.md`, run by hand; new guide pictures get no places until then) | SDE | Later, if the owner wants it |
| Gunsmith: what each weapon must have and the wiki's example build | SDE | Done, live (#3) |
| Story: chapters, ending choices and warnings | SDE | Done, live (#4) |
| Redesign: overview, search everything, compact quest list, full-screen map panel, hideout and item filters, keep or sell, progress from the game's log folder, first visit, Interchange's hidden caches | SDE | Done, live (#5) |
| Faction, level and loyalty from the game's log (the game logs neither: quests that need them raise the profile), only the newest character per game mode | SDE | Pull request, waiting for the owner's merge |
