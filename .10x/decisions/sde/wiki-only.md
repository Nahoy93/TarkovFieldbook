# Game data from the wiki alone

The owner asked (28 Nov 2026) to use only the Escape from Tarkov Wiki and drop tarkov.dev, "även om kartorna blir svårare att göra". This replaces the wiki-first step (the wiki's values over tarkov.dev's, never released): there is no second source, no comparison and no difference table any more.

## What was built

- **Reading** (`scripts/data/wiki.ts`, `fetchWiki`): the Quests, Historical content, Event content, Seasons, Locations and Traders categories, then the Events, Hideout, season, location, trader and `Map:<location>` pages, current quest pages plus those of running events and the season, the item pages they link to, and the picture addresses (`prop=imageinfo`), 50 titles per request with a pause and the generic user agent `quest-data-sync/1.0`. Parsers: `wiki-pages.ts` (quests, events, seasons), `wiki-places.ts` (hideout, locations, traders, items, interactive maps).
- **Building** (`scripts/data/build.ts`, `buildSnapshot`, pure): one bundle builds each mode. Ids are slugs of page titles (quest names without " (quest)"). Quests: trader, maps, level per mode, faction, tier and unlock counter, previous quests with Accept/Fail status (a group of alternatives becomes a 'previousAny' note), loyalty and reputation requirements (Scav karma is Fence reputation, with its comparison), keys, objectives typed by their first words (quest items get `*QuestItem` types and stay off the item list; a hand-over line without links takes the items of the find line above it), rewards. Kappa is Collector and its chain (alternatives not followed); Lightkeeper the chain before his first quest. Arena quests (the separate game) are left out. Traders, hideout stations and levels, maps (description, raid time, players, extracts and transits with conditions, bosses, keys, pictures, interactive map counts) and items with icons.
- **Script** (`scripts/fetch-data.ts`): reads the wiki once, writes every mode, fails if a mode has no quests, traders, stations or maps. `--fixtures` builds from `fixtures/wiki/pages.ts` through `wiki-store.ts`, which answers the API calls from the sample pages; `md5.ts` gives the sample pictures their real upload paths without Node modules, so the app tests can build the sample data too.
- **App**: map cards rewritten (picture, facts, full extract and key lists, links to the wiki's interactive map and pictures), station pictures in the hideout, trader portraits in the quest filter, footer and Settings credit only the wiki, wiki differences and "From the wiki" tags removed.
- **Saved progress** (`src/state/legacy.ts`, `legacy-ids.json`): saved state and exports are version 2. Version 1 progress (tarkov.dev ids) is moved to the new ids on load (zustand `migrate`, async, the table loaded on demand as its own chunk) and on import. The table was made once from the last tarkov.dev snapshots and the CI recording of the wiki: quests by the wiki page tarkov.dev linked (redirects followed), items by the game id in the item page's `node` field (name as fallback), traders and stations by name.
- **Removed**: `json-api.ts`, `normalize.ts`, `translate.ts`, `wiki-compare.ts`, `fixtures/raw/`, the `--no-wiki` flag, `WikiDiff`/`WikiSummary` types and their texts and styles.

## Live numbers (CI recording of 28 Nov 2026, replayed offline)

- PvP: 490 quests (17 USEC-only, 17 BEAR-only), 11 Kappa, 29 available at level 1 per faction and 9 maybe, 170 unlock counters all explained, no requirement on a missing quest. PvE is the same apart from 5 prestige quests. Seasonal: 503 quests, 2 events (The Goons and Black Division Conflict, Season 1: KORD BREACH with 21 quests).
- 11 traders, 26 stations (68 levels), 13 maps (119 extracts, 29 transits, 35 bosses, 230 keys, 34 pictures), 904 items of which 900 have a picture.
- Id table: 496 quests, 11 traders, 26 stations, 421 items. The 66 tarkov.dev quests without a new id are all marked removed on the wiki. Every hideout item and 214 of 217 single-item hand-overs map.

## Deviations, trade-offs and risks

- No boss spawn chances, map positions, hazards or BTR stops; the wiki has none. Our own interactive map will need quest positions from somewhere: the wiki's `Map:` pages have markers, but none for quests.
- Hand-overs of "any 3 medicine items" are kept as text, without the accepted items. Dialogue requirements do not exist on the wiki.
- Hideout levels lack the implicit "previous level of the same station" requirement and Hall of Fame level 1's module requirements where the wiki table leaves them out.
- Factory and Night Factory, and Ground Zero 21+, share one page each, so they are one map card.
- The wiki is edited by anyone: a broken page can drop a quest for a day. The deploy fails only on empty parts; smaller losses show in the deploy log line per mode.
- The fandom hosts are blocked in the development sandbox. Live data was read through a temporary GitHub Actions branch (`research/wiki-only`, approved by the owner, deleted afterwards) and replayed offline; screenshots use placeholders for the wiki's pictures.
