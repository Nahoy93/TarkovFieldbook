# Phase 0: foundation

## What was built

- **Data snapshot** (`scripts/fetch-data.ts`, `scripts/data/*`): reads the static files at `json.tarkov.dev/{regular|pve}/{traders,items,maps,hideout,tasks}` plus each `_en` language file (`http.ts`: GET with retries on network errors, 429, 5xx and cut-off bodies; a 404 is retried once with `.json`). `translate.ts` applies the document's JSONPath `translations` list and then translates any remaining "<id> Field" key it finds. `json-api.ts` finds the records (lists or objects keyed by id, under `data.<name>` or `data` itself), resolves id references under alternative key names (`trader`/`trader_id`, `map`/`location_id`, `keys`/`key_ids`, ...) and rebuilds the nested shape `normalize.ts` reads. Items are optional; the four other datasets are required. `meta.parts` records each dataset, unresolved ids (`references`) and texts that still look like keys (`texts`). The run fails if a collection comes out empty (with the field names it saw) or most task names are untranslated. Flags: `--fixtures`, `--if-missing`, `--fallback-fixtures`, `--mode`. `TARKOV_JSON_URL` overrides the host.
- **Fixtures** (`fixtures/raw/*.json`): 14 sample tasks (chains, level locks, faction variants, keys, zones, marker items, trader unlock), 7 traders, 4 stations, 3 maps. Sample data only; the UI shows a banner when `meta.source === 'fixtures'`.
- **Quest logic** (`src/domain/quests.ts`): status per task (done, failed, available, locked) with lock reasons. Requirement statuses: complete, failed, active (active = prerequisite available or done, since starting a quest is not tracked). Unknown prerequisites are ignored; cycles are guarded. `marksWithPrerequisites` marks a quest and its whole chain.
- **Patch 1.1 gating** (Kord Breach, 2026): in the live data only 205 of 506 quests have prerequisites; side quests are gated by trader loyalty level (`traderRequirements`, type `level`) and by `otherRequirements` (168 `globalVariable >= n` counters, one per trader group, raised by completing more of that trader's quests; 12 `dialogue`). Nothing in the data says what raises a counter. Decision (recommended to the owner, built while the choice is open): the profile stores LL per trader (`Profile.traders`, missing = 1) and LL requirements lock quests; a quest whose only open conditions are counters or dialogue gets status `maybe` and its own "Maybe" list. Reputation requirements stay unverified chips.
- **Hideout and items** (`hideout.ts`, `items.ts`): next-level and all-remaining needs, found-in-raid kept as separate rows (`<id>:fir`), "any of" objectives grouped (`any:<ids>`), quest hand-overs counted once (giveItem/plantItem/mark, not findItem), currency excluded from totals.
- **State** (`src/state/`): settings (lang, theme, mode) plus one profile per mode (faction, level, task marks, station levels, collected counts). Saved data and imported files go through the same sanitizer.
- **UI**: quests, maps overview (placeholder for the interactive map), hideout, items, settings. Eight themes ported from mockup 2 as CSS token sets.
- **CI/CD**: `ci.yml` (fixtures, lint, typecheck, test, build) and `deploy.yml` (tests, live data, build with `BASE_PATH`, GitHub Pages; daily schedule).

## Deviations from the plan

- No service worker yet ("PWA-ready" deferred); offline support fits better with the map phase.
- Trader loyalty levels are shown as unverified requirements (dashed chips), not tracked.
- Game texts are English: tarkov.dev has no Swedish.

## Tech debt and risks

- The json.tarkov.dev layout is not formally documented and cannot be reached from the development sandbox; the adapter reads field names defensively and is tested against the sample data rewritten into that layout (`json-api.testing.ts`). The deploy log and `meta.parts` show what the live files gave.
- The GraphQL path (`queries.ts`, `graphql.ts`, `merge.ts`) was removed when tarkov.dev's API went down in mid-2026.
- The snapshot is one JSON per mode; if it grows large, split tasks and maps.
- Item icons load from tarkov.dev's image host at runtime.
