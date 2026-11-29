# SDE decisions

## Active features

| Slug | Description | Status |
| --- | --- | --- |
| phase-0-foundation | App scaffold, data snapshot script (first json.tarkov.dev, now the wiki), quest/hideout/item logic, i18n, themes, local progress, CI and Pages deploy | On main, live |
| phase-2-wiki-events-season | Unlock counters by tier, running events grouped by event, seasonal mode | On main, live |
| wiki-only | All game data from the Escape from Tarkov Wiki; tarkov.dev removed; map cards from location pages; saved progress moved to the new ids | On main, live |
| quest-map | Own interactive maps (Leaflet) with the wiki's map pictures and markers, pins and guide pictures for the active quests (`maps.json`), and the places the guides' map pictures mark (`guide-places.json`) | On main, live (with the review of all active quests' places) |
| quest-requirements | Quest requirements checked against the wiki; traders opened by a quest (Jaeger, BTR Driver), choices, waits, maybe quests on the map | On branch `claude/quest-requirements`, waiting for the owner's OK |

## Cross-cutting notes

- Stack: Vite 8 + React 19 + TypeScript 7 (strict), zustand 5 (persist), i18next 27, Vitest 5, oxlint. Node >= 22.18 runs the `.ts` scripts directly (type stripping).
- The app never calls the wiki's API at runtime. `scripts/fetch-data.ts` reads the Escape from Tarkov Wiki (the only source, owner's decision of 28 Nov 2026) and writes `public/data/{pvp,pve,seasonal}.json`; the app reads those. Pictures load from the wiki's image server.
- Wiki texts shown in the app are CC BY-SA; the footer credits the wiki.
- Ids are slugs of wiki page titles. Saved state and exports carry a version; version 1 (tarkov.dev ids) is migrated through `src/state/legacy-ids.json`.
- Pure logic lives in `src/domain/` and `scripts/data/` and is unit tested. Views stay thin.
- Texts: `src/i18n/en.ts` defines the keys; `sv.ts` must match (enforced by `src/i18n/i18n.test.ts`).
- Hash routing (`#/quests`, `#/map/customs`) so GitHub Pages needs no rewrites.
- Heavy view code loads on demand (`React.lazy`): Leaflet only with the map, the id table only for old progress.
