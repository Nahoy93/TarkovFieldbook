# SDE: the app after patch 1.4

**Feature:** `patch-1-4-update` · **Date:** 1 Jan 2027 · **Design:** `.10x/specs/2027-01-01-patch-1-4-update.md` · **ADR:** ADR-004 · **Architect:** `.10x/decisions/architect/patch-1-4-update.md`

## What was asked

The owner, 1 Jan 2027: update the app with everything from the latest game update, the maps too. That is patch 1.4.0.0 (26 Dec 2026) with 1.4.0.1 (29 Dec). The wiki is the only source (the owner's rule of 28 Nov 2026); he approved reading it for the maps and the story, and the quest guides of End of the Line with his choice of a map with pins.

## What came by itself, and the publish by hand

- The nightly deploy reads the wiki, so the quests, Season 2, the events, the location End of the Line, the items, the crafts and the trades needed no work.
- It had stopped on 30 and 31 Dec. The wiki merged the Battle Pass documents' four kinds of places into one on Factory and Ground Zero (51 places became 40, and 55 became 25), and the drop guard reads that as more than 10 % of one map's markers lost. Nothing was lost.
- The owner chose to publish past the guard: "Deploy to GitHub Pages" run by hand on `main` with `allow_drop`, live on 1 Jan 2027 at 04:25 UTC. The site then had 507 quests in PvP and PvE (498 before) and 523 in the seasonal mode, Season 2, the Christmas event, and End of the Line with its extracts, boss and six quests.

## What was built (one pull request)

1. **The story** (`src/data/story.ts`, `src/domain/story.test.ts`): The Ticket's Savior route asks for 5 PMCs in one raid on Interchange and 5 in one raid on Shoreline (no co-op extracts), a new letter from Prapor costs 6,256,000 roubles, and Boreas cannot be started with the poster in the seasonal mode. Checked on 1 Jan 2027 against patch 1.4.0.1 (`STORY_CHECKED`, `STORY_PATCH`); the settings test reads the patch from there.
2. **The places of the new guide pictures** (`scripts/data/guide-places.json`, `scripts/data/objective-places.json`, `scripts/guide-places/review.json`): a run of the guide-places tools on the 11 map pictures the patch's guides brought. Six pictures got places, eight in all; five mark an extract or transit the quest already has a pin at. `export.py` got `--update` for a run on only the new pictures, with its own tests (`scripts/guide-places/test_export.py`, now run by CI). The README has the run.
3. **A map made by hand for End of the Line** (`scripts/data/hand-maps.json`, `hand-maps.ts`, ADR-004): the owner's choice over showing the picture alone. The wiki's picture of the game's floor plan is the map, with nine places for two quests (Risk Management: six rooms where the server spawns; The Guiding Hand - Price of Scientific Discovery: lobby, checkpoint, operating room). `buildMapData` uses it only while the wiki has no interactive map and the page still shows the same upload of the picture; `handWarnings` says in the deploy when it stops applying. `MapPlan.hand` is new and `MapPlan.wiki` optional.
4. **The app's side** (`src/pages/MapPage.tsx`, `src/overlays/SettingsSheet.tsx`, `src/i18n/`): a line beside the map (among the layers and under "About") says what the map is, on which day the places were set, and what the picture leaves out; a place's card says "set by hand from the quest guide"; the settings list the map with the other data written by hand.
5. **The wiki's picture where a location has no map** (`MapPage.tsx`, `.noplan.wikipic`): the first picture of the location's page fills the map view, with a line that it has no markers, and opens large. That is what a map made by hand falls back to, and what the next new location shows from its first night.

## Deviations from the design

- **The card's wording.** The design had no word on it. The places are `marked` pins, and "marked in the guide picture" would be untrue for them, so on a plan with `hand` the app words that reason as "set by hand from the quest guide". The data keeps `reason: 'marked'`: an app older than the data shows such a pin as before instead of failing on an unknown reason.
- **The deploy's warning about maps without an interactive map** now says what the app shows for them and names the map made by hand as a way out.

## Found by looking, not by the tests

The tests have no layout, so the built app was opened in a browser (Playwright, the wiki's pictures served from local copies) at 1440 by 900 and 390 by 844.

- The picture view for a location without a map laid out as a strip 50 px high: its class `pic` is the item pictures' box. Renamed to `wikipic`, and the picture now fills its cell whatever its shape.
- The place cards said "marked in the guide picture" (see above).

## How it was checked

- Test first, each test seen failing for its reason: `scripts/data/hand-maps.test.ts` (11, with the real file: every place inside the picture, with a name, a reason and an objective, no two places of a quest on each other), `src/hand-map.test.tsx` (4: the picture as the map with the places, the line beside it, the wiki's own maps keep their wording, the settings), `src/patch.test.tsx` (the picture view and the warning), `scripts/guide-places/test_export.py` (2). Checks that passed at once were broken on purpose to see them fail.
- The whole suite: 73 files, 555 tests. Lint (7 warnings, as before), type check and build pass.
- On the real wiki (a temporary workflow on the branch, taken out again): the data built as the deploy builds it, compared with the published data. No count dropped, no quest changed, and the only warnings were the two known ones (40 quests without a game id, Arena's quests without a map). 14 plans, End of the Line's with the picture's upload of 26 Dec 2026; nine pins there, each with its objective and guide picture; Lay the Cable 4 new pins, Failed Retreat 2, The Mark 1. The suite passed on that data too, with the snapshot tests that render every page.

## Limits and debt

- **Four of End of the Line's six quests have no place.** Junction Station, Strategic Reserve - Reconnaissance and The Guiding Hand - Invitation send you to the train station, which the floor plan does not show. Suspicious Med History's guide names rooms by door signs that the legend does not have.
- **The closet** between B3 and R8 has no code on the plan; its place is read from the drawing and is less sure than the others.
- **Two quests share the Checkpoint (T1)**: their pins lie on each other, as two quests' pins on one marker of the wiki's maps do. Each is reached from its quest in the list.
- **Not kept offline.** The service worker saves map pictures by the name of the wiki's base pictures (`scripts/pwa/sw.js`), so this one needs a network. Left as it is: the owner was not asked.
- **No position, markers, caches or cultists** on the map made by hand.
- **The drop guard** stopped two nights for a tidy-up on the wiki. Proposed to the owner: let one map lose up to half its markers without a stop. Not built; only if he says yes.
- **Waiting on others:** 40 quests have no game id until tarkov.dev has them (the logs cannot tick them); the Windows app does not know what the game's log calls End of the Line and asks the first time the map loads.
