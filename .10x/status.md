# Status

## Current phase

Improvements from the review of 13 Dec 2026: the owner picked 41 of 55 proposals, built in seven steps, one pull request each. On `main` and live: step 1, design and safety (see `.10x/decisions/sde/improvements-batch-1.md`, #7), step 2, quests and planning (`improvements-batch-2.md`, #8), step 3, data (`improvements-batch-3.md`, #9), step 4's first part (`improvements-batch-4.md`, #10), step 7's first part, hideout and offline (`improvements-batch-7.md`, #11), step 6, share and sync with friends (`improvements-batch-6.md`, #12; the sync server is deployed, and the site offers sharing once the owner has set its address), and step 5's first part, the position from a screenshot (`improvements-batch-5.md`, #13; F2 waits for the owner's log folder). Before them: the redesign and faction, level and loyalty from the log, on `main` and live. Step 7's second part (where items are found, crafts and barters) is in its pull request. Step 4's second part (K6, K3b and K4's cultist circles) is built on top of it and follows in the last pull request.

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
| Step 3, data: D1–D5 | SDE | Done, live (#9); its first deploy read 496 game ids from tarkov.dev and found nothing new against the published data |
| Step 4, the map: K3a, K7, K4, K6, K9, K3b | SDE | K3a, K7 and K4's layers done, live (#10, the first part); K9 needs no change (the wiki has no newer Customs picture); K6, K3b and K4's cultist circles built on top of step 7's second part, for the last pull request |
| Step 5, the log and the screenshots: F2, F3 | SDE | F3 done, live (#13), from tarkov.dev's extract positions read once; F2 waits for a session folder from the owner's game |
| Step 6, share and sync with friends (own small Cloudflare server, the owner's choice): F5, F12, F6 | SDE | Done, live (#12); the server is deployed, and the site offers sharing once the owner has set `SYNC_URL` (the guide is in the project's files) |
| Set up Cloudflare for the sync server | Owner | Steps 1–5 done (the server was deployed when step 6 merged); steps 6–7 left: the `SYNC_URL` variable and a new build of the site |
| Step 7, hideout and offline: F4, F10, F13, F19 | SDE | F19 and F4 done, live (#11, the first part); F10 and F13, from the second read of the wiki, in their pull request |
