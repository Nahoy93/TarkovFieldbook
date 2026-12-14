# Improvements, step 3: data

Step 3 of the seven the owner approved on 13 Dec 2026 (see `improvements-batch-1.md`): D1–D5. The one outside source is tarkov.dev's quest ids (D1). The owner allowed that on 13 Dec 2026 ("Wikin, TarkovMonitor och id"), and only for quest ids. Nothing else was fetched from the sandbox. The wiki, the live site and tarkov.dev answer 403 there, so the live part was tested with stubs and saved data.

## What was built

- **D1 The game's quest ids in the data step** (`scripts/data/game-ids.ts`, `public/data/game-ids.json`):
  - The data step asks tarkov.dev for every quest's id, name and wiki link, in both game modes. It tries the GraphQL API first (`api.tarkov.dev/graphql`). If that fails it reads `json.tarkov.dev/{regular,pve}/tasks` with the `tasks_en` texts, because the API was down for months in 2026.
  - Ids are matched to wiki quests by the wiki link, then by name, with the wiki's redirects (`matchGameTasks`).
  - Ids from the published `game-ids.json` are kept for quests that still exist. Fresh ids override them, and the old table (`src/state/legacy-ids.json`, 496 quests up to 31 Aug 2026) fills the rest.
  - If tarkov.dev cannot be read, the step warns and keeps the ids from before. It never stops a deploy.
  - Quests without an id are listed as a warning. They cannot be ticked from the game's logs.
  - The app reads the file once (`loadGameIds` in `src/data/load.ts`, checked by `gameIdTable`). The log reading uses it and falls back to the old table (`taskIds` in `src/app/logs.ts`).
  - The log's "not recognised" note now says that new quests are known once the data has been updated.
- **D2 A dry run for a patch and a new season** (`src/patch.test.tsx`):
  - The test uses the sample wiki pages plus:
    - a new map (End of the Line) with a new boss (Povodyr) and no interactive map;
    - a quest there with a hand-over that names no item;
    - a quest on a place with no page (Rail Yard);
    - season 2 with its own seasonal quest.
  - The data step builds them and warns about what needs work by hand.
  - The app renders the map (it opens on "About", with the boss), the quest, the overview, the items and the hideout without console errors.
- **D3 Compare with the published data** (`scripts/data/compare.ts`, `scripts/data/published.ts`):
  - Before writing, the data step reads the live site's files (`--published <url>`; the deploy passes the Pages address).
  - It compares counts: quests, objectives, items to hand over, traders, stations, hideout levels, maps, extracts, interactive maps, guide pictures and pins, and markers per map.
  - If any count drops by more than 10 % (`DROP_LIMIT`), the step stops before writing. The live site keeps its data, and the drops are in the log and the run's summary. A run started by hand with `allow_drop` (`--allow-drop`) writes anyway, for a patch that really removed things.
  - Each run also records which quests were added, changed (objectives, level, requirements, loyalty, map, trader, name) or removed. These are kept for 14 days in `meta.changes`, one entry per day (`rollChanges`).
  - The app shows them as "Nytt i datan":
    - a nudge on the overview with an "Okej" button, remembered in `tarkovfieldbook.changesSeen`;
    - a section in the settings' game data.
  - A new player is not shown what changed before they came (`unseenChanges`).
  - Sample data is never compared.
- **D4 Hand-made data, dated and checked**:
  - The settings show when the data written by hand was last checked: the Story (date and patch), the guide places (`made` in `guide-places.json`) and each map's hidden caches (`checked` in `cache-places.json`, in `maps.json` as `checked`).
  - The data step warns, without stopping a deploy (`scripts/data/checks.ts`), about:
    - quests on places that are no map;
    - maps without an interactive map;
    - new maps;
    - a seasonal mode where no season runs;
    - new guide map pictures without places;
    - places no guide shows any more;
    - quests with places whose objectives changed.
  - The guide picture matching moved to `scripts/guide-places/pictures.ts` (no file access), so the checks and tests can use it.
- **D5 Hideout and hand-overs**:
  - Every hideout level above 1 now needs the station's level before. The wiki's table leaves it out; in the real data it was missing from all 42 such levels.
  - A non-optional hand-over without item links ("Hand over any 10 items from the Food category") becomes an item of its own (`itemText`, a `text:` need). It gets the line's number as its count and found-in-raid status when the line says so.
  - "Hand over the items" after a find line uses the find line's words.
  - The items page shows such a need with a hand icon and its words, in English like the wiki, with no link.
  - In the real data, 41 of 44 such hand-overs get counted. The three without a number ("Hand over the AK-74") stay as objectives.

## Deviations, trade-offs and risks

- D1 depends on tarkov.dev, which was down from mid-2026 (the GraphQL API) and may not have the 25 newest quests. The first live run will show it. Until then those quests have no id, and the warning lists them.
- D3: a real patch that removes more than 10 % of something stops the scheduled deploy. Someone then has to run the workflow by hand with `allow_drop`. The site keeps the old data meanwhile, which is the point.
- D3: the first deploy compares against data in the older format. It records added and removed quests, but not changed ones, so the first day does not list every quest as changed (`changesFormat`).
- D4: the warnings are in the deploy log and the run's annotations. Nothing reads them unless someone looks. They do not mail anyone.
- D5: text needs are counted by hand, since the app cannot know which food items the player meant. Their keys (`text:<objective id>`) change if the wiki reorders the objectives.
- The main chunk is 528 kB (167 kB gzip), up from 525 kB in step 2. Main was already over Vite's 500 kB warning (510 kB) before steps 2 and 3.
- Tests: 251 (212 before):
  - `scripts/data/game-ids.test.ts`, `src/data/gameIds.test.ts`, `scripts/data/compare.test.ts`, `scripts/data/checks.test.ts`;
  - text hand-overs and the level before in `build.test.ts` and `items.test.ts`;
  - the dry run `src/patch.test.tsx`;
  - app tests for the game ids in the log, the text need row and "Nytt i datan".
- Checked on the saved real data (12 Dec 2026, turned into what this build gives): all tests pass. In a browser (desktop, and a phone in Swedish), checked:
  - the text row and its counter;
  - the nudge, which stays hidden after "Okej";
  - the settings section;
  - Bitcoin Farm level 2 needs level 1.
