# TarkovFieldbook

A companion for Escape from Tarkov: quest tracker, hideout planner, a list of items to collect and interactive maps with your active quests. In Swedish and English, for PvP, PvE and the seasonal mode.

> **På svenska:** TarkovFieldbook är ett hjälpverktyg för Escape from Tarkov. Du väljer fraktion och nivå, bockar av quests och ser direkt vilka som låses upp, med krav, nycklar och belöningar på varje quest. I hideouten ställer du in stationernas nivåer och får en lista över allt du behöver till nästa nivå och till allt som är kvar. Pågående event visas med sina quests, och säsongsläget har säsongens egna quests och regler. Kartorna är wikins kartbilder som du kan zooma och dra i, med uttag, bossar, låsta dörrar och nycklar, och dina aktiva quests med sina platser och bilderna från deras guider. All speldata kommer från Escape from Tarkov Wiki. Översikten visar vilken karta som passar bäst för nästa raid och vad du ska ta med, och Ctrl K söker i allt. Framstegen sparas lokalt i webbläsaren, separat för PvP, PvE och säsongsläget.

## Status

The foundation (phase 0), trader levels (phase 1), events, the seasonal mode, game data from the Escape from Tarkov Wiki alone (phase 2), our own interactive maps with the active quests (phase 3) and the new design (December 2026) are in place.

- **Overview**: the best map for your next raid (its quests on the map, objectives left and what to bring), maps by number of quests, progress, quests about to open, loyalty levels to raise with one click, hideout levels you can build now and the events that run now.
- **Quests**: a compact list beside the chosen quest's details, with keyboard shortcuts and an undo on every mark. Faction, level and loyalty level (LL) per trader, done and failed marks, objectives to tick off, automatic unlocking from prerequisites (complete, failed and started) and trader levels, requirements, needed keys and rewards on every card, filters by status, trader, event and map, Kappa and Lightkeeper progress, and "done, with all earlier quests" for players who start mid-wipe. Since patch 1.1 many side quests also wait for more completed quests at their trader's loyalty tier; the wiki says how many, so the card counts them ("Completed LL1 Prapor quests: 1 of 3") and the quest unlocks by itself. What the data cannot check (a story chapter, another condition the wiki only describes in words, a previous quest from an event that is not running) is listed separately as "maybe available".
- **Gunsmith**: every Gunsmith quest shows the weapon to modify and what it must have, as the wiki's guide lists it: durability, ergonomics, recoil, sighting range, weight, size, magazine, suppressor and the named parts (with their colour). Below, the wiki's example build: each part with the traders that sell it and at which loyalty level or barter, alternatives grouped ("OR"), and pictures of the finished build.
- **Story**: the story chapters in order (how each starts, its steps, maps and major evidence) and the choices that decide the ending. Choose Savior, Survivor, Debtor or Fallen and every choice on the way says what to pick, with a warning where the other answer closes your ending; the panel beside lists the warnings ahead, the way there, its cost and what the ending needs (hideout levels and evidence are counted for you). The BTR choice follows the quest you marked done. The story is written by hand in `src/data/story.ts` (the wiki words it as prose), checked against the wiki's chapter pages (patch 1.3.0.2), with a link to each chapter's wiki page.
- **Events**: the events that run now, from the wiki, with their quests grouped under each event, its dates and what it changes.
- **Seasonal mode**: a third game mode with its own progress. It is the PvP quests plus the season's quests, rules and events from the wiki; quests the season does not have are left out, and the hideout needs no found-in-raid items when the season says so.
- **Hideout**: set each station's level, see at once which stations can be built, need items, are locked or are done, what the next level needs (items, station levels, trader levels, skills) and totals for the next level and for everything left. A station's panel lists what it crafts at each level, from the wiki: what each craft takes (a tool it gives back is marked), how long it takes, and what still holds it back (a level to build, a quest). A craft you can make starts its countdown in one click, with its name and the wiki's time (before the Crafting skill, which the app does not know; the time can be changed).
- **Items**: one list of items to collect for the hideout and quests, with counts you can fill in or tick off, for the next step or for everything left. Found-in-raid items are marked and can be shown alone. "Keep or sell?" finds an item you looted and says whether a quest or hideout level needs it, and how to get it: where its wiki page says it is found (containers and places, in the wiki's words), the crafts in the hideout that make it and the barter trades that give it, with what each takes and whether you can use it yet.
- **Maps**: the wiki's map picture of each map to zoom and drag, in full screen, with the markers of the wiki's interactive map in layers you turn on and off, one by one or with a preset (extracts, transits, bosses, locked doors, keys, caches, switches and more). Interchange's hidden caches are read from re3mr's map on the wiki, since the interactive map marks none there (`scripts/data/cache-places.json`); for Reserve the wiki lists caches but shows no places, and the map says so. The cultists layer also draws where cultists appear, as circles from the wiki's page Cultists (Customs, Woods and Shoreline; on Night Factory and Ground Zero for level 21+ they may be anywhere, which the layer panel says), and a circle's card has what the page says and its picture. Your active quests on the map are listed beside it, and a quest's marker on the map opens that quest there; choosing one in the list flies to its places (the keys and doors it needs, its bosses, extracts, switches and items, and the places its guide's map pictures mark, with a dashed ring and a button for the picture) and shows its objectives, what to bring and the pictures of its guide on the wiki, which open large. The panel's tabs also list what to bring for all active quests on the map and the items to collect, which you can tick off with the map open. One button ("Behövs") shows the containers and caches that may hold an item you still need for your next quests and hideout levels, by the places the wiki's item pages name: the layer panel counts those items per container type, a container's card lists them, and each item in the panel's list shows on the map where it may be. Raid mode shows only what the raid needs and keeps the screen awake. The panel's last tab describes the map as the wiki does: raid time, players, extracts with their conditions, transits, bosses and keys. On a computer with Chrome or Edge the map can show where you stand: the game names each screenshot after your position, so once you pick the game's Screenshots folder (Documents › Escape from Tarkov › Screenshots), every screenshot you take in a raid puts you on the map, with the way you look. Ending raid mode, or opening another map in it, takes you off the map until your next screenshot, so the last raid's position does not stay on the next map. Only the files' names are read, and only on your computer. The app remembers the folder and that you follow it: the next visit follows it again by itself, or after one click on the map when the browser wants its permission again. Friends you share with see you on the same map, as a dot with your name and how old the screenshot is, until you end raid mode or stop, and at most 30 minutes after the screenshot; a switch under Share and sync turns that off.
- **Chat with friends**: where the site has a sync server, friends you share with can chat. The chat button in the top bar (there wherever the site has a sync server; with no one to chat with yet, the chat says what it takes) counts the new messages and opens the past week's; what you write goes to everyone you share with, and you read the friends whose links you added. For fun, a friend's new message plays as Morse code, also behind the game on a computer, with switches for hearing it, for hearing it in raid mode, and for letting friends hear yours. Messages are encrypted in the browser like everything you share; the server keeps them for a week. Stopping a share stops that friend hearing you.
- **Search everything**: Ctrl K (or /) finds quests, items, maps and stations, and runs commands such as "level 25", a style or a game mode.
- **Get from the game**: choose the game's log folder and the app reads your done and failed quests, the game mode and the account ID; in Chrome and Edge it can follow the log while you play and tick off quests as you complete them. The game logs neither your level nor your faction, so the quests tell what they can: a quest only BEAR or USEC gets sets the faction, and the level and loyalty levels a quest needs raise the profile's (never lower it). Only the newest character of each game mode counts, so quests from an earlier wipe stay out. Everything is read in the browser.
- **Settings**: Swedish or English, eight military-inspired styles, PvP, PvE or the seasonal mode, export, import and reset of progress, and where the game data comes from. A first visit asks for game mode, faction, level and the quests already done (or shows an example profile); progress saved before the new design is kept.
- **As an app**: install it from Chrome or Edge on a computer ("Installera appen" in the menu, or the browser's own install button) or from the share menu on an iPhone or iPad. It gets a window and an icon of its own, with shortcuts to the map, the quests, the hideout and the items, and works without a network. It keeps itself up to date while it is open: it looks for the nightly data and new versions every half hour and when you come back to it, loads them when you have been away a while, and otherwise offers them in a banner. An app and a browser tab on the same computer keep in step, and a sync or friend link that opens in the browser can be pasted in the app.

The design was redone in December 2026 from a clickable prototype; the styles are the same eight.

## Getting started

You need Node.js 22.18 or newer (`.nvmrc` has the version used in CI).

```sh
npm install
npm run dev
```

`npm run dev` first builds the game data if it is missing, from the wiki. When the wiki cannot be reached it falls back to the sample wiki pages in `fixtures/wiki/`, and the app shows a banner saying it uses sample data.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run data` | Fetch fresh game data for PvP, PvE and the seasonal mode from the wiki (`-- --mode pve` builds one mode) |
| `npm run data:fixtures` | Build the game data from the sample wiki pages, without network |
| `npm run places:review` | Open the review view for the objectives' places, at http://localhost:5199 (after `npm run data`; see `scripts/guide-places/README.md`) |
| `npm test` | Run the unit and component tests (Vitest) |
| `npm run typecheck` | Type check the app and the scripts |
| `npm run lint` | Lint with oxlint |
| `npm run build` | Build the site into `dist/` |

## Game data

All game data comes from the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com/). `scripts/fetch-data.ts` reads it once through the wiki's MediaWiki API (`scripts/data/wiki.ts`), 50 pages per request with a pause in between and a generic user agent, and builds a snapshot per game mode (`scripts/data/build.ts`): `public/data/pvp.json`, `pve.json` and `seasonal.json`. The app only reads these files, never the wiki directly, so it loads fast and works the same for everyone.

What it reads:

- **Quests**: every page in the Quests category, except those in "Historical content" (removed from the game), quests of Escape from Tarkov Arena (a separate game) and event quests whose event is not running. The infobox gives the trader, maps, Kappa, the loyalty tier ("LL requirement") and how many completed quests of that tier a patch 1.1 unlock counter needs ("LL quests"); the Requirements section gives level, previous quests ("Accept [[X]]" and "Fail [[X]]" set the status X must have), loyalty levels, Scav karma and other conditions; "PvP: 30<br/>PvE: 20" gives a value per mode; "[[X]] (+6hr)" is a wait after X, shown but not counted; quests whose `{{Multiple choice}}` notes name each other are a choice, and once one is done the others are locked. Objectives and rewards are the wiki's lines (English), with the items they link to. Kappa is the Collector quest and every quest before it; Lightkeeper the quests before his own.
- **Events and the season**: the running events on the Events page, and the current season's page (dates, rules, seasonal quests, `{{Seasonal change}}` notes).
- **Hideout**: the module tables on the Hideout page (items, station, trader and skill requirements, build times).
- **Traders**: the trader pages (loyalty levels and their requirements, portraits, and the quest that opens a trader: "To get access to Jaeger you need to complete the quest [[Introduction]]", which every quest of that trader then needs).
- **Maps**: the location pages (description, raid time, players, extracts and transits with their conditions, bosses, keys, map pictures) and the wiki's interactive map pages (`Map:Customs`): the map picture, its size, and every marker with its kind, position, text, links and picture.
- **Quest places and pictures** (`public/data/maps.json`, `scripts/data/build-maps.ts`, shared by the modes and loaded with the map view): the wiki has no quest markers, so a quest gets the markers its objectives point to: the spawn of a key to find, the door of a key to use, a boss to kill, an extract to leave through, a switch or an item it names. The pictures are those in the Guide section of each quest page, with their captions. Places that a guide's map picture marks in red come from `scripts/data/guide-places.json` (199 places for 125 quests): the pictures were matched with the interactive maps' pictures and their rings and outlines read and checked by eye, now and then and not daily (`scripts/guide-places/README.md`), so they can be a little off. Which objective a pin is for where the words do not say (the door of a key the quest needs, a place several objectives share), and places no marker or picture gives, were approved by hand in a small review view (`npm run places:review`) and are kept in `scripts/data/objective-places.json`.
- **Your position on the map** (`scripts/data/map-positions.json`): how a position in the game becomes a point on each interactive map's picture. It was made once from tarkov.dev's extract positions, matched by name with the wiki's extract markers (10 maps; at the extracts it was made from, game and picture are 1 to 9 metres apart on average), and is only used with the picture it was made for: when the wiki changes a map's picture, the data step warns and that map shows no position until it is made again.
- **Where cultists appear** (`scripts/data/cultist-areas.json`): the Location section of the wiki's page Cultists and the three map pictures it shows, read once on 14 Dec 2026 and kept by hand. The Woods and Shoreline pictures are the interactive map's pictures with red rings, read as circles; the Customs picture is a drawn 3D map, so its area was placed by hand and is covered by three circles. Like the positions, the circles are only used with the picture they were placed on: when the wiki changes a map's picture, the data step warns and that map shows no circles until they are placed again.
- **Gunsmith builds** (`scripts/data/wiki-gunsmith.ts`): the "[[M4A1]] specifications:" lists of a Gunsmith page's Guide, read into stats with their limits ("45 or greater ergonomics" is ≥ 45) and named parts, and the Build section's tabber: each weapon's shopping list (attachment, sold by, loyalty level; "<hr/>" separates traders) and its modding screen and inspect view pictures. Pages with several weapons ("PP-19-01 Shop. List") are paired by the tab's name.
- **Items**: the pages the quests, the hideout and the maps link to, for icons and to tell keys and quest items apart. Pictures are linked from the wiki's image server, not copied.
- **Where items are found, crafts and trades** (`public/data/items.json`, `scripts/data/build-items.ts`, shared by the modes): the "Location" section of those item pages (a container's page, "* In [[PC block]]s", or a place in words), and the tables of the Crafts and Barter trades pages (`scripts/data/wiki-trades.ts`): what each row takes and gives, the station's level and time or the trader's loyalty level, power, and what unlocks it (a quest to complete or accept, a story chapter, or other words shown as the wiki writes them). Tools are told apart by their icon, which has the wiki's blue wrench ("Screwdriver tool.png"). The map matches the places with the types of its containers and caches (`src/map/loot.ts`), since item pages and maps write some names differently ("Sport bag" and "Sports Bag", "Dead Scav" and "Body"). Stations, traders, quests and items get the snapshots' ids, and src/snapshot.test.tsx checks that they match before a deploy.

Ids are made from page titles ("Gunsmith - Part 1" is `gunsmith-part-1`), so saved progress keeps working from one day to the next. Progress saved before the switch to the wiki used tarkov.dev's ids; `src/state/legacy-ids.json` maps them to the new ones once, when the app or an imported file finds such progress.

What the wiki does not have, the app does not show: spawn chances of bosses, places of quests its markers do not name (a quest that only says "the stash in the dorms" has its pictures, but no pin), and dialogue choices. A hand-over of "any 3 medicine items" is listed as the wiki words it, without the items it accepts. Quest texts and item names are in English, the wiki's language; everything in the interface is translated.

If the wiki gives no quests, traders, stations or maps for a mode, the script fails instead of writing an empty snapshot. `meta.parts` records what each part gave, and the Settings page says if a part is missing.

## Progress and privacy

All progress is stored in the browser's `localStorage`, separately for PvP, PvE and the seasonal mode. Nothing is sent anywhere unless you turn on sync, share with a friend or chat, where the site has a sync server: then it is encrypted in the browser first, with a key only the links carry (see `sync/README.md`). Settings has export and import of a JSON file for backups and moving between devices.

## Deployment

`.github/workflows/deploy.yml` builds the site with fresh data and publishes it to GitHub Pages on every push to `main`, once a day, and on demand. To turn it on, go to the repository's **Settings → Pages** and set **Source** to **GitHub Actions**. If the wiki cannot be read, the build fails and the previous version stays online.

`.github/workflows/ci.yml` runs lint, type check, tests and a build with sample data on other branches and pull requests.

## Project layout

```
scripts/            data snapshot script (reading the wiki, building the snapshots) and its tests
scripts/guide-places/  how the places marked in the guides' map pictures were found, and the review view for the objectives' places (run by hand)
fixtures/wiki/      sample wiki pages in the wiki's format, for tests and the offline data build
src/data/           data types and loading
src/domain/         quest, hideout and item logic, with tests
src/state/          saved progress (zustand + localStorage), import and export
src/i18n/           Swedish and English texts (sv.ts and en.ts have the same keys)
src/styles/         the eight styles (themes.css), the design's tokens built on them (tokens.css) and the layout (app.css, more.css)
src/app/            what the pages share: routes, the model of the game data and your progress (model.ts), actions with undo, toasts and controls (ui.tsx), reading the game's log
src/pages/          the pages; LMap.tsx is the map (Leaflet, loaded on demand)
src/overlays/       search, settings, the chat, first visit and what's new
src/map/            the map's layers and the active quests' places
src/sync/           sync, sharing and the chat with friends: the engine, the encryption and the chat's connections
sync/               the sync server, a Cloudflare Worker (see sync/README.md)
```

## Credits

Game data comes from the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com/). The wiki's community content is available under [CC BY-SA](https://www.fandom.com/licensing); the texts the app shows from it (quest objectives and rewards, map descriptions and extract notes, event and season rules) keep that license, and the app credits the wiki in its footer. Pictures, including the map pictures and the markers' positions on them, are shown from the wiki and its image server. Maps are drawn with [Leaflet](https://leafletjs.com/) (BSD-2-Clause). TarkovFieldbook is a fan-made tool and is not affiliated with or endorsed by Battlestate Games. Escape from Tarkov and its content are trademarks and copyright of Battlestate Games.

## License

[MIT](LICENSE)
