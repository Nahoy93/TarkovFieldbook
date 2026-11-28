# SDE decisions

## Active features

| Slug | Description | Status |
| --- | --- | --- |
| phase-0-foundation | App scaffold, data snapshot script (json.tarkov.dev), quest/hideout/item logic, i18n, themes, local progress, CI and Pages deploy | On main, live |
| phase-2-wiki-events-season | Wiki check against tarkov.dev, unlock counters by tier, running events grouped by event, seasonal mode | Branch `research/wiki-events-maps`, waiting for the owner's look before main |

## Cross-cutting notes

- Stack: Vite 8 + React 19 + TypeScript 7 (strict), zustand 5 (persist), i18next 27, Vitest 5, oxlint. Node >= 22.18 runs the `.ts` scripts directly (type stripping).
- The app never calls tarkov.dev or the wiki at runtime. `scripts/fetch-data.ts` reads json.tarkov.dev and the Escape from Tarkov Wiki and writes `public/data/{pvp,pve,seasonal}.json`; the app reads those. The wiki is a second source: its failure never fails the data step.
- Wiki texts shown in the app are CC BY-SA; the footer credits the wiki when the snapshot has a wiki part.
- Pure logic lives in `src/domain/` and `scripts/data/` and is unit tested. Views stay thin.
- Texts: `src/i18n/en.ts` defines the keys; `sv.ts` must match (enforced by `src/i18n/i18n.test.ts`).
- Hash routing (`#/quests`) so GitHub Pages needs no rewrites.
