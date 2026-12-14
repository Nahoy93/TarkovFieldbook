# Status

## Current phase

Improvements from the review of 13 Dec 2026: the owner picked 41 of 55 proposals, built in seven steps, one pull request each. Step 1, design and safety (see `.10x/decisions/sde/improvements-batch-1.md`), and step 2, quests and planning (`improvements-batch-2.md`), are on `main` and live (#7, #8); step 3, data (`improvements-batch-3.md`), is in a pull request for the owner to merge. Before it: the redesign and faction, level and loyalty from the log, on `main` and live. Step 4, the map (`improvements-batch-4.md`), is built in part (#10); its second part (K6, K3b and K4's cultist circles, all built) follows in a second pull request, after step 7's second part. Step 7, hideout and offline (`improvements-batch-7.md`), is built in two parts: the first before step 6, the second (where items are found, crafts and barters) on top of step 5. Step 6, share and sync with friends (`improvements-batch-6.md`), is built on top of step 7. Step 5, the log and the screenshots (`improvements-batch-5.md`): F3, the player's position on the map from a screenshot, is built on top of step 6; F2 waits for the owner's log folder.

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
| Faction, level and loyalty from the game's log (the game logs neither: quests that need them raise the profile), only the newest character per game mode | SDE | Done, live (#6) |
| Review of the whole tool: 55 proposals with pros and cons (design, function, data); the owner picked 41 | SDE | Done (13 Dec 2026) |
| Step 1, design and safety: U1–U9, K1, F7, F15–F18, O1, O3 | SDE | Done, live (#7) |
| Step 2, quests and planning: F1, F8, F9, F14 | SDE | Done, live (#8) |
| Step 3, data: D1–D5 | SDE | Pull request, waiting for the owner's merge |
| Step 4, the map: K3a, K7, K4, K6, K9, K3b | SDE | K3a, K7 and K4's layers in a pull request (#10); K9 needs no change (the wiki has no newer Customs picture); K6, K3b and K4's cultist circles built on top of step 7's second part, for a second pull request (K3b: 57 places approved from the text, the rest for the owner in the review view; the circles from the wiki's page Cultists, the owner's choice, with Customs' placed by hand) |
| Step 5, the log and the screenshots: F2, F3 | SDE | F3 built (after step 6), from tarkov.dev's extract positions read once; F2 waits for a session folder from the owner's game |
| Step 6, share and sync with friends (own small Cloudflare server, the owner's choice): F5, F12, F6 | SDE | Built, after step 7; the guide to the Cloudflare account is in the project's files |
| Set up Cloudflare for the sync server (guide steps 1–4 any time; 5–7 after step 6 merges) | Owner | Guide given |
| Step 7, hideout and offline: F4, F10, F13, F19 | SDE | F19 and F4 built (before steps 5 and 6); F10 and F13 built on top of step 5 from the second read of the wiki, for a second pull request after step 5's |
