# Phase 0: foundation

## What was built

- **Data snapshot** (`scripts/fetch-data.ts`, `scripts/data/*`): tarkov.dev GraphQL fetched per root in parts (`queries.ts`). Required parts must succeed; optional parts may fail and are recorded in `meta.parts`. A part can list alternative field sets (e.g. `items` vs legacy `item`). Parts are deep-merged by `id`, hideout `level`, or `item.id` (`merge.ts`) and normalized to `src/data/types.ts` (`normalize.ts`). Flags: `--fixtures`, `--if-missing`, `--fallback-fixtures`, `--mode`. `TARKOV_API_URL` overrides the endpoint.
- **Fixtures** (`fixtures/raw/*.json`): 14 sample tasks (chains, level locks, faction variants, keys, zones, marker items, trader unlock), 7 traders, 4 stations, 3 maps. Sample data only; the UI shows a banner when `meta.source === 'fixtures'`.
- **Quest logic** (`src/domain/quests.ts`): status per task (done, failed, available, locked) with lock reasons. Requirement statuses: complete, failed, active (active = prerequisite available or done, since starting a quest is not tracked). Unknown prerequisites are ignored; cycles are guarded. `marksWithPrerequisites` marks a quest and its whole chain.
- **Hideout and items** (`hideout.ts`, `items.ts`): next-level and all-remaining needs, found-in-raid kept as separate rows (`<id>:fir`), "any of" objectives grouped (`any:<ids>`), quest hand-overs counted once (giveItem/plantItem/mark, not findItem), currency excluded from totals.
- **State** (`src/state/`): settings (lang, theme, mode) plus one profile per mode (faction, level, task marks, station levels, collected counts). Saved data and imported files go through the same sanitizer.
- **UI**: quests, maps overview (placeholder for the interactive map), hideout, items, settings. Eight themes ported from mockup 2 as CSS token sets.
- **CI/CD**: `ci.yml` (fixtures, lint, typecheck, test, build) and `deploy.yml` (tests, live data, build with `BASE_PATH`, GitHub Pages; daily schedule).

## Deviations from the plan

- No service worker yet ("PWA-ready" deferred); offline support fits better with the map phase.
- Trader loyalty levels are shown as unverified requirements (dashed chips), not tracked.
- Game texts are English: tarkov.dev has no Swedish.

## Tech debt and risks

- Optional query fields are educated guesses against the tarkov.dev schema; the first live run (deploy workflow) will show which parts fail in `meta.parts`.
- The snapshot is one JSON per mode; if it grows large, split tasks and maps.
- Item icons load from tarkov.dev's image host at runtime.
