# SDE decisions

## Active features

| Slug | Description | Status |
| --- | --- | --- |
| phase-0-foundation | App scaffold, data snapshot script (first json.tarkov.dev, now the wiki), quest/hideout/item logic, i18n, themes, local progress, CI and Pages deploy | On main, live |
| phase-2-wiki-events-season | Unlock counters by tier, running events grouped by event, seasonal mode | On main, live |
| wiki-only | All game data from the Escape from Tarkov Wiki; tarkov.dev removed; map cards from location pages; saved progress moved to the new ids | On main, live |
| quest-map | Own interactive maps (Leaflet) with the wiki's map pictures and markers, pins and guide pictures for the active quests (`maps.json`), and the places the guides' map pictures mark (`guide-places.json`) | On main, live (with the review of all active quests' places) |
| quest-requirements | Quest requirements checked against the wiki; traders opened by a quest (Jaeger, BTR Driver), choices, waits, maybe quests on the map | On main (30 Nov 2026, on top of the quest sorting) |
| redesign | The whole app in the design of the clickable prototype: overview, search everything, compact quest list, full-screen map panel, hideout and item filters, keep or sell, progress from the game's log folder, first visit; Interchange's hidden caches | On main, live (#5; faction, level and loyalty from the log #6) |
| improvements-batch-1 | Step 1 of 7 of the review's improvements, design and safety: touch targets, Back closes panels, search keeps the first keys and reads objectives, contrast and screen readers, the phone map, the remembered logs folder, a new season with an archive, undo per change, an error boundary, backup reminders, the daily update kept alive, a content security policy | Done, live (#7); the chosen quest row's fix merged (#16) |
| improvements-batch-2 | Step 2 of 7, quests and planning: started quests (by hand, from the log), the map worth a raid and why, a Kappa and Lightkeeper planner, skills in the hideout | Done, live (#8) |
| improvements-batch-3 | Step 3 of 7, data: the game's quest ids from tarkov.dev, a dry run for a patch and a new season, a stop on big drops and "Nytt i datan", hand-made data dated and checked, the level before in the hideout and hand-overs that name no item | Done, live (#9) |
| improvements-batch-4 | Step 4 of 7, the map: the guides' places linked to their objectives, a filter per container type, a layer each for cultists, raiders and snipers; no newer Customs picture exists; in a second part, the containers that may hold what you need (on top of step 7's second part), which objective a guide's place is for, approved by hand in a review view, and where cultists appear, as circles from the wiki's page Cultists | Done, live (#10, #15) |
| improvements-batch-7 | Step 7 of 7 (built before 5 and 6), hideout and offline: install as an app and work without a network, hideout countdowns with notifications; in a second part, where items are found and the crafts and barters that give them (`items.json`), and a station's crafts with a one-click countdown | Done, live (#11, #14) |
| improvements-batch-5 | Step 5 of 7, the log and the screenshots: the player's position on the map from a screenshot taken in the game (10 maps, a transform per map from tarkov.dev's extract positions); which map the log says follows | F3 done, live (#13); F2 waits for the owner's log folder |
| improvements-batch-6 | Step 6 of 7, share and sync with friends (own Cloudflare Worker, end-to-end encrypted): sync between devices with a link or QR code, a link per friend, friends' quests on the map and the overview | Done, live (#12); the site offers sharing once the owner has set the server's address (`SYNC_URL`) |
| position-follow-and-share | After the review, from the owner: the position follows new screenshots by itself after a reload (one click when the browser asks), and friends who get a share see it on the same map | In a pull request (14 Dec 2026) |

## Cross-cutting notes

- Stack: Vite 8 + React 19 + TypeScript 7 (strict), zustand 5 (persist), i18next 27, Vitest 5, oxlint. Node >= 22.18 runs the `.ts` scripts directly (type stripping).
- The app never calls the wiki's API at runtime. `scripts/fetch-data.ts` reads the Escape from Tarkov Wiki (the game data's only source, owner's decision of 28 Nov 2026) and writes `public/data/{pvp,pve,seasonal}.json`; the app reads those. Pictures load from the wiki's image server.
- Files every mode shares: `maps.json` (loaded with the map view) and `items.json` (where items are found, crafts and trades, loaded with the snapshot as `Bundle.itemInfo`). Either may be missing or broken: the app then works without what it gives. Their ids are the snapshots' (stations, traders, quests, items), and `src/snapshot.test.tsx` checks that before a deploy.
- The one exception: the data step reads the game's quest ids from tarkov.dev into `public/data/game-ids.json` (owner's go-ahead of 13 Dec 2026, quest ids only). The log reading uses them. If tarkov.dev cannot be read, the ids from before are kept. tarkov.dev's extract positions were read once (14 Dec 2026, the owner's go-ahead for once) to make `scripts/data/map-positions.json`; they are not read again, and a map whose wiki picture changes loses its position until it is made again.
- The deploy compares the new data with the published data and stops before writing when a count drops by more than 10 %; a run by hand with `allow_drop` writes anyway. Warnings about what needs work by hand (`scripts/data/checks.ts`) never stop a deploy.
- Wiki texts shown in the app are CC BY-SA; the footer credits the wiki.
- Ids are slugs of wiki page titles. Saved state and exports carry a version; version 1 (tarkov.dev ids) is migrated through `src/state/legacy-ids.json`.
- Pure logic lives in `src/domain/` and `scripts/data/` and is unit tested. Views stay thin.
- Texts: `src/i18n/en.ts` defines the keys; `sv.ts` must match (enforced by `src/i18n/i18n.test.ts`).
- Hash routing (`#/quests`, `#/map/customs`) so GitHub Pages needs no rewrites.
- Heavy view code loads on demand (`React.lazy`): Leaflet only with the map, Story, search, the settings panel and the first visit when opened, the id table only for old progress and the game's log.
- Pages stay thin: what several pages need is worked out once in `src/app/model.ts`; marks go through `src/app/actions.ts`, which offers an undo.
- Every page sits in an error boundary (`src/app/ErrorBoundary.tsx`), and so do search and the settings panel.
- Panels opened through `useUI` (search, the settings panel, the keyboard help) and the picture viewer add a history step, so Back closes them (`src/app/back.ts`); a new panel should go through the same layers.
- Sync and sharing (`src/sync/`) exist only when the build has a server address (`syncServer()`); without one, nothing of it shows. A shared or synced field must be added to the payloads and the merge in `src/sync/merge.ts`. The position from the screenshots is only in the friends' shares (`FriendPayload.pos`), never in the player's own record. A link (`#/sync/…`, `#/friend/…`) opens through `useUI.link` and leaves the address at once.
- The built page has a content security policy (`contentPolicy` in `vite.config.ts`): a new picture or data host must be added there. The sync server's origin is added to `connect-src` when the build has `VITE_SYNC_URL`.
- Things other than the profile that the browser keeps: `tarkovfieldbook.archive` (archived seasons), `.backupAt`, `.backupReminder`, `.backupSnooze`, `.changesSeen`, `.follow` and `.followShots` (whether the logs and the screenshots were followed), `.news`, `.sync` (the sync and friends' links, with their keys, and the position shown to friends), and the logs and screenshots folders in IndexedDB (`tarkovfieldbook` / `handles`, keys `logs` and `shots`).
- The quest list's filters live in `src/app/filters.ts` with the hideout's; `showQuests` opens the list with a collection's quests.
- Profile parts besides the marks: `started` (quests under way), `skills` (by the wiki's skill name) and `timers` (hideout countdowns, `build:<station>` and `craft:<station>`). All are keyed parts of `undoPatches`.
- The service worker (`scripts/pwa/sw.js`, made by `scripts/pwa/plugin.ts` at build time) saves the build's files, the data and the wiki's map pictures, in the caches `tfb-app-<version>`, `tfb-data`, `tfb-maps` and `tfb-pictures`. A file in `public/` that the app needs offline must be listed in `PUBLIC_FILES`. The app's files are matched by address alone (`ignoreVary`).
