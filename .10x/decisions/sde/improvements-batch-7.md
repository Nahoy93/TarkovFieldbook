# Improvements, step 7: hideout and offline

Step 7 of the seven the owner approved on 13 Dec 2026 (see `improvements-batch-1.md`): F4, F10, F13, F19. It is built before steps 5 and 6, since step 6's sync uses its service worker and step 5 waits for the owner. F19 and F4 need no outside source and are built. F10 (where items are found) and F13 (crafts and barters) need a look at how the wiki keeps that data first. The owner allowed one temporary run in CI for it ("Wikin, TarkovMonitor och id", 13 Dec 2026), and is told what it read.

## What was built

- **F19 Install as an app, and work without a network** (`public/manifest.webmanifest`, `public/icons/`, `scripts/pwa/plugin.ts`, `scripts/pwa/sw.js`, `src/app/pwa.ts`):
  - A web app manifest and icons (192, 512, a maskable 512, and Apple's touch icon) let the site be installed.
  - The settings offer "Installera som app" where the browser can (`beforeinstallprompt`), and say how on iPhone and iPad (Dela → Lägg till på hemskärmen).
  - A service worker is made at build time (`serviceWorker()` in `vite.config.ts`). It holds the build's files and a version that changes when they do.
  - The app's files are saved when a version installs, and served from the save. They are matched by address alone (`ignoreVary`), see the risks below.
  - The page and the game data come from the network first, and from the save when the network fails or takes more than 6 seconds. So the app starts offline with the data of the day it last had a network, and a banner says from when.
  - Map pictures from the wiki are saved once opened, the newest 24. Other wiki pictures are saved only when the wiki lets the site read them (up to 400), since a picture it may not read takes a lot of room.
  - A new version takes over at once. The open page keeps its code and the next start uses the new one.
  - The browser's bar (`theme-color`) follows the chosen style.
- **F4 Hideout countdowns, with a notification when one is done** (`src/app/timers.ts`, `src/app/Countdown.tsx`, `timers` in the profile):
  - "Starta bygget" in a station's next level builds it as before (the game takes the items when the build starts) and counts the wiki's build time down.
  - A station that makes things (`MAKERS`: crafts, bitcoins, the scav case, the cultist circle) can count down what it makes, with a name and a time.
  - The time left can be changed, for a build started a while ago, and a countdown is removed with one click.
  - Stations with a countdown come first on the hideout page and say how long is left. The overview lists them.
  - When one is done the app says so in a toast, and with a notification from the system where the browser allows it. Permission is asked the first time a countdown starts. The notification goes through the service worker, and a click on it shows the app.
  - A web page cannot wake itself, so this works while the app is open. What ended while it was closed is told in one message at the next start. Each countdown is told once (`told`), in any game mode.
  - Countdowns are a keyed part of the profile (`timers`, keys `build:<station>` and `craft:<station>`), so they follow undo, backups and exports.

## What the wiki research found (14 Dec 2026)

The first read ran once in Actions (run 49213010107) and was removed from the branch again; its results are in the project's files (`granskning/backup/research/results/`).

- **F13 crafts and barters:** the wiki keeps them as two large tables, the Crafts page (by station: bitcoin farm, booze generator, intelligence center, lavatory, medstation, nutrition unit, water collector, workbench) and the Barter trades page (by trader, with the loyalty level). There are no Lua modules or data pages for them, so the data step would read the tables.
- **F10 where items are found:** item pages have a "Location" section that lists containers and places (the power supply unit: PC block, sport bag, dead Scav, ground cache, buried barrel cache).
- A second read gets the two tables in full and the location sections of the items the hideout and quests need, to build and test the parsers. Both follow in a second pull request for step 7.

## Deviations, trade-offs and risks

- F19 was first committed with a fault: the worker saved the app's files without an Origin header, and the browser asks for the code of a page opened later (the map, the goals, the Story) with one. A server that answers `Vary: Origin` (Vite's preview does) then made those pages fail without a network. Found in a browser check and fixed in a commit of its own. GitHub Pages' headers were not checked from the sandbox; the fix works whatever they are.
- F19: the data comes from the network first, so a slow network waits up to 6 seconds before the save answers. The banner says when the data shown is saved data.
- F19: wiki pictures the wiki does not let the site read are not saved offline, except map pictures. Quest pictures may be missing without a network.
- F4: craft times depend on the Crafting skill, which the app does not know, so a craft's time is what the player writes.
- F4: on iPhone and iPad, notifications only work when the site is installed on the home screen (the app says so). Phones may pause a page in the background, and then the notification comes when the app is opened again.
- The main chunk is 549 kB (173 kB gzip), up from 533 kB in step 4.
- Tests: 277 (262 in step 4): `scripts/pwa/plugin.test.ts`, `src/app/pwa.test.ts`, `src/app/timers.test.ts`, countdowns in `src/state/profile.test.ts` and `src/state/store.test.ts`, and app tests for the "no network" banner, installing and the countdowns.
- Checked in Chromium on a build with the saved real data:
  - Offline after one visit: the overview, quests, items, hideout, the Customs map, the Story, the Kappa goals and the weapon builds all open from the save, with the "no network" banner. The only failed requests were wiki pictures, which the check blocked.
  - Countdowns: starting Generator level 2 and a Moonshine craft; the tiles and the overview card; a craft that ended gave a toast and a system notification through the worker ("Weapon parts är klar i Workbench") and was marked told. No console errors.
  - The phone layout of the countdown box and the tiles (390 × 844).

## Part 2: where items are found, crafts and barters (F10, F13), 14 Dec 2026

Built on top of step 5 after the second read of the wiki (research run 49216765058, removed from the branch again; its results are in the project's files, `granskning/backup/research2/results/`). It goes in its own pull request after step 5, and before step 4's second part, whose items on the map (K6) use F10's data.

### What was built

- **Data** (`public/data/items.json`, shared by the modes like `maps.json`):
  - `scripts/data/wiki-trades.ts` reads the Crafts and Barter trades pages: a table per station or trader, a row per craft or trade with "→" in cells 2 and 4. A row gives the items it takes and gives (icon, page, count), the station's level and time or the trader's loyalty level, power ("required during the entire process"), and what unlocks it: quests to complete or accept (any one of them), a story chapter (a page title's "(story chapter)" dropped), or other words kept as the wiki writes them.
  - A tool the craft gives back is told by its icon, which has the wiki's blue wrench (`/ tool\.\w+$/`, "Screwdriver tool.png"). Such an icon is used for an item only when no other icon shows it.
  - `foundIn` in `scripts/data/wiki-places.ts` reads an item page's "Location" (or "Locations") section: a line that is one link (with "In", "On", "the" and a plural ending) gives the page's name, any other line its plain words. "Key Location" sections are not read. `parseItem` keeps them as `found`.
  - `scripts/data/build-items.ts` gives every craft, trade and item the snapshots' ids: stations and traders by name (loosely matched), quests through the wiki's redirects, items through `itemRefs` (taken out of `buildSnapshot` in `scripts/data/build.ts`, so both make an item's reference the same way).
  - `scripts/fetch-data.ts` writes the file, compares its counts with the published file (crafts, barter trades, items with places: a drop of more than 10 % stops the deploy, as for the other files), and warns when either page gives nothing. `fetchWiki` reads two more pages (Crafts, Barter trades) and looks up their item icons with the rest.
- **App**:
  - `loadItemData` (`src/data/load.ts`) and `Bundle.itemInfo` (`src/app/model.ts`). A missing or broken `items.json` gives an empty one, and the app works as before. The items it names join `m.items`, so "Keep or sell?" finds them too.
  - `src/domain/trades.ts`: `tradeIndex` (crafts by station and by what they give, trades by what they give, sorted by level, built once per file), `questsOpen`, `canCraft` (the station's level, level 1 when the wiki gives none), `canBarter` (the trader's level, 1 when not set). A story chapter is not tracked, so it holds nothing back; it is shown instead.
  - `src/app/Trades.tsx`: "Så får du tag på den" under "Keep or sell?": where the item is found (chips, the wiki's English names), the crafts that make it and the trades that give it, each with what it takes and whether the player can use it yet ("Kräver Workbench nivå 2 · questen Shortage"); those the player can use first.
  - A station's panel (`src/pages/Hideout.tsx`): a folded "Tillverkning" card ("43 av 91 går att göra nu") with the station's crafts by level, a search over what they make and take (from nine crafts), and a "Räkna ned" button on a craft the player can make. It starts the craft countdown with the item's name and the wiki's time; a toast offers an undo, and while it runs the other buttons wait (the game makes one at a time). A level card says how many crafts the level adds.
  - On a narrow screen, where "Keep or sell?" sits below the list, an item picked in the list scrolls the panel into view.

### Deviations, trade-offs and risks

- The countdown uses the wiki's craft time. The Crafting skill shortens it in the game, and the app does not know that skill, so the button's title says so and the time can be changed.
- Places are the wiki's words, in English, as the item pages write them, and not checked against the maps; many pages list the same few random containers (sport bag, ground cache, dead Scav, buried barrel cache). The second read found places for 228 of 308 item pages; of the 119 items the hideout needs, 109 have places and 49 a craft or a trade.
- Items that only the crafts and trades name have no page read, so their id comes from the link's title. If the Crafts page links an item by an old name that redirects, the craft would not show on the item's own panel. In the real tables every item name the hideout uses matched.
- The wiki's tables are free text: a change in their layout gives no crafts or trades. The data step then warns, and the deploy stops on a drop of more than 10 % from the published file.
- `items.json` from the real tables is about 0.3 MB (50 kB gzip); the main chunk is 586 kB, 10 kB more than step 5.

### Tests and checks

- Tests: 332 (314 in step 5): `scripts/data/wiki-trades.test.ts`, `scripts/data/build-items.test.ts`, `src/domain/trades.test.ts`, `foundIn` in `scripts/data/wiki-places.test.ts`, `itemCounts` and the published `items.json` in `scripts/data/compare.test.ts`, an `items.json` check in `src/snapshot.test.tsx` (stations, traders and items known; quests that are not, at most 5 %), and app tests for "Så får du tag på den" and a station's crafts. The sample pages have a Crafts and a Barter trades page and two items with places.
- The real tables from the second read: 211 crafts at 8 stations, 447 trades with 8 traders, every station, trader and quest id found in the real PvP snapshot.
- Checked in Chromium on a build with the real snapshot and those tables: the panel for the gas analyzer, corrugated hose, bolts and graphics card; Workbench (91 crafts, 43 open with level 1), search, a countdown started from the list with its toast; Intelligence Center not built (0 of 27); the English texts and the phone layout (390 × 844); no console errors. Pictures were blocked in the check, so icons show their placeholders.
