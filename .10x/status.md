# Status

## Current phase

Improvements from the review of 13 Dec 2026: the owner picked 41 of 55 proposals, built in seven steps, one pull request each, all on `main` and live: step 1, design and safety (see `.10x/decisions/sde/improvements-batch-1.md`, #7), step 2, quests and planning (`improvements-batch-2.md`, #8), step 3, data (`improvements-batch-3.md`, #9), step 4, the map (`improvements-batch-4.md`, #10 and #15), step 5's first part, the position from a screenshot (`improvements-batch-5.md`, #13), step 6, share and sync with friends (`improvements-batch-6.md`, #12; the owner set `SYNC_URL` on 14 Dec 2026 and the site was built again, so it offers sharing), and step 7, hideout and offline (`improvements-batch-7.md`, #11 and #14). Left: F2 (which map the log says), waiting for the owner's log folder.

After the review (14 Dec 2026), from the owner: a chosen quest row slid under the next one (fixed, live, #16; see `improvements-batch-1.md`, "Later fixes"); the position follows new screenshots by itself, and friends who get a share see it (`position-follow-and-share.md`, live, #17); the app on a computer, installed from Chrome or Edge (the owner's choice over an .exe), kept up to date while it is open, with sync working in the installed app (`desktop-app-and-updates.md`, live, #18); ending raid mode takes the position off the map and out of the friends' shares (`raid-end-clears-position.md`, live, #19); and a live chat between friends, with their new messages played as Morse code (`friends-chat.md`, live, #20); its button now always shows and the chat says what it takes (live, #21); and a quest's marker on the map opens that quest in the list beside it (`map-marker-opens-quest.md`, live, #22); and writing in the chat in Morse code with keys of the player's own, in the game through an add-on for Chrome and Edge (`morse-keys-addon.md`, in a pull request). Then, from the owner: a click on the map's free ground closes the quest a marker opened, so all markers show again (`map-marker-opens-quest.md`, "Later changes", in the same pull request).

Then (17 Dec 2026), from the owner: the whole app as a Windows program that follows the game's logs and screenshots by itself, clear of the anti-cheat, with sharing, the position and the chat working (`windows-app`). Designed (`.10x/specs/2026-12-17-windows-app-design.md`, `.10x/adrs/001-windows-app-shell-shows-the-site.md`): a Tauri shell that shows the published site and gives it eight commands. The owner chose that over a built-in copy and over Electron on a card. The base is being built on `claude/project-thread-mbn60r`; 15 improvements (W1 to W15) wait for the owner's ticks on the page "TarkovFieldbook som Windows-app".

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
| Step 4, the map: K3a, K7, K4, K6, K9, K3b | SDE | Done, live: K3a, K7 and K4's layers (#10), K6, K3b and K4's cultist circles from the wiki's page Cultists, the owner's choice (#15); K9 needs no change (the wiki has no newer Customs picture) |
| Step 5, the log and the screenshots: F2, F3 | SDE | F3 done, live (#13), from tarkov.dev's extract positions read once; F2 waits for a session folder from the owner's game |
| Step 6, share and sync with friends (own small Cloudflare server, the owner's choice): F5, F12, F6 | SDE | Done, live (#12); the server is deployed and the site has its address (`SYNC_URL`, 14 Dec 2026) |
| Set up Cloudflare for the sync server | Owner | Done: the server was deployed when step 6 merged; `SYNC_URL` set and the site built again on 14 Dec 2026 |
| Step 7, hideout and offline: F4, F10, F13, F19 | SDE | Done, live: F19 and F4 (#11), F10 and F13 from the second read of the wiki (#14) |
| Fix: a chosen quest row slid under the next one (the list box's class `sel` on the row) | SDE | Done, live (#16) |
| The position follows new screenshots by itself; friends who get a share see it on the map | SDE | Done, live (#17) |
| The app on a computer (install from Chrome or Edge, shortcuts, links into an open app), new data and versions while the app is open, the windows in step, links pasted in the installed app | SDE | Done, live (#18) |
| Ending raid mode takes the position off the map until the next screenshot, and friends stop seeing it | SDE | Done, live (#19) |
| A live chat between friends (WebSockets, the owner's choice after reading Cloudflare's WebSocket docs), with Morse code: switches for hearing it, in raid mode, and for letting friends hear yours | SDE | Done, live (#20) |
| The chat button always shows where the site has a sync server; the chat says what it takes and names friends whose app is older | SDE | Done, live (#21) |
| A quest's marker on the map also opens that quest in the list beside it, where the list shows | SDE | Done, live (#22) |
| Writing in the chat in Morse code: a Morse key and a send key of the player's own, a speed, the draft above the app with the chat closed; an add-on for Chrome and Edge for keying in the game (Ctrl+Shift+1, 2, 3) | SDE | In a pull request (`morse-keys-addon.md`) |
| A click on the map's free ground closes the quest a marker opened, so all markers show again | SDE | In a pull request (#23, with the Morse keys) |
| The Windows app: design, the owner's choice of technology | CTO, PM, Architect | Done (17 Dec 2026): Tauri showing the site |
| The Windows app, base: shell, folders found, logs and screenshots followed, game keys, notifications, installer, tests on Linux and Windows | SDE | In progress |
| The Windows app, improvements W1 to W15 | SDE | Waits for the owner's ticks |
