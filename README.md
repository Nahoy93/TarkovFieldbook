# TarkovFieldbook

A companion for Escape from Tarkov: quest tracker, hideout planner, a list of items to collect and (soon) interactive maps. In Swedish and English, for PvP, PvE and the seasonal mode.

> **På svenska:** TarkovFieldbook är ett hjälpverktyg för Escape from Tarkov. Du väljer fraktion och nivå, bockar av quests och ser direkt vilka som låses upp, med krav, nycklar och belöningar på varje quest. I hideouten ställer du in stationernas nivåer och får en lista över allt du behöver till nästa nivå och till allt som är kvar. Pågående event visas med sina quests, och säsongsläget har säsongens egna quests och regler. Datan från tarkov.dev jämförs med Escape from Tarkov Wiki, så borttagna quests sorteras bort och skillnader syns. Framstegen sparas lokalt i webbläsaren, separat för PvP, PvE och säsongsläget.

## Status

The foundation (phase 0), trader levels (phase 1) and the wiki check with events and the seasonal mode (phase 2, first part) are in place. The interactive map is next.

- **Quests**: faction, level and loyalty level (LL) per trader, done and failed marks, automatic unlocking from prerequisites (complete, failed and started) and trader levels, requirements, needed keys and rewards on every card, filters by status, trader, event and map, Kappa and Lightkeeper progress, and "done, with all earlier quests" for players who start mid-wipe. Since patch 1.1 many side quests also wait for more completed quests at their trader's loyalty tier; the wiki says how many, so the card counts them ("Completed LL1 Prapor quests: 1 of 3") and the quest unlocks by itself. What the data cannot check (a dialogue choice, a previous quest that is only on the wiki) is listed separately as "maybe available".
- **Events**: the events that run now, from the wiki, with their quests grouped under each event, its dates and what it changes.
- **Seasonal mode**: a third game mode with its own progress. It is the PvP data plus the season's quests, rules and events from the wiki; quests the season does not have are left out, and the hideout needs no found-in-raid items when the season says so.
- **Wiki check**: tarkov.dev is compared with the Escape from Tarkov Wiki. Quests the wiki marks as removed from the game are left out. Where the two disagree (a quest's trader, level, previous quests, loyalty level, unlock counter, map, faction or Kappa; a map's raid time, players, extracts, bosses or transits; a hideout level's items, build time or requirements), the card shows both under "The wiki says otherwise". Settings lists what was left out.
- **Hideout**: set each station's level, see what the next level needs (items, station levels, trader levels, skills) and totals for the next level and for everything left.
- **Items**: one list of items to collect for the hideout and quests, with counts you can fill in or tick off. Found-in-raid items are kept apart.
- **Maps**: an overview of the map data that is already fetched (extracts, transits, bosses, locked doors, hidden stashes, hazards, BTR stops). The interactive map comes in the next phase.
- **Settings**: Swedish or English, eight military-inspired styles, PvP, PvE or the seasonal mode, export, import and reset of progress, and what the wiki check found.

The visual direction follows the design mockup made at the start of the project.

## Getting started

You need Node.js 22.18 or newer (`.nvmrc` has the version used in CI).

```sh
npm install
npm run dev
```

`npm run dev` first builds the game data if it is missing. It fetches from tarkov.dev and the wiki. When tarkov.dev cannot be reached it falls back to the sample data in `fixtures/raw/` (with the sample wiki pages in `fixtures/wiki/`), and the app shows a banner saying it uses sample data.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run data` | Fetch fresh game data for PvP, PvE and the seasonal mode from tarkov.dev and the wiki (`-- --no-wiki` leaves the wiki out) |
| `npm run data:fixtures` | Build the game data from the sample data, without network |
| `npm test` | Run the unit and component tests (Vitest) |
| `npm run typecheck` | Type check the app and the scripts |
| `npm run lint` | Lint with oxlint |
| `npm run build` | Build the site into `dist/` |

## Game data

`scripts/fetch-data.ts` reads the static JSON files that [tarkov.dev](https://tarkov.dev) publishes at `json.tarkov.dev` (`regular/` for PvP, `pve/` for PvE) and writes normalized snapshots to `public/data/pvp.json` and `public/data/pve.json`. The app only reads these files, never tarkov.dev directly, so it loads fast and works the same for everyone. (tarkov.dev's GraphQL API has been unavailable since mid-2026; its own site uses the JSON files too.)

Each dataset (tasks, traders, hideout, maps, items) is a document whose records point to each other by id and hold translation keys instead of texts, plus an English language file. The script applies the texts (`scripts/data/translate.ts`), resolves the ids (`scripts/data/json-api.ts`) and normalizes the result (`scripts/data/normalize.ts`). Items are optional: without them the snapshot is still written, with item ids as names. What happened to each dataset, and any ids or texts that could not be resolved, is recorded in `meta.parts`, which the Settings page shows. If the file layout changes so that records are no longer found, the script fails with a summary of the field names it saw. `TARKOV_JSON_URL` can point the script at a mirror.

tarkov.dev has no Swedish game texts, so quest names, item names and objectives are in English. Everything in the interface is translated.

### The wiki step

After tarkov.dev the script reads the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com/) through its MediaWiki API (`scripts/data/wiki.ts`): the quest pages, the Events page, the current season's page, the Hideout page and the location pages, 50 pages per request with a pause in between and a generic user agent. It matches quests by their wiki link, then:

- leaves out quests in the wiki's "Historical content" category (removed from the game), and in the seasonal mode the quests the season says cannot be obtained;
- reads which loyalty tier each patch 1.1 unlock counter counts (the infobox's "LL requirement" and "LL quests");
- adds the quests of running events and of the current season that tarkov.dev does not have yet (marked "From the wiki", with the wiki's English texts);
- records where the wiki and tarkov.dev disagree, on quests, maps and hideout levels.

The seasonal snapshot (`public/data/seasonal.json`) is the PvP data with the season applied. The wiki is a second source: if it cannot be read, the snapshots are written without it, the app works as before, and Settings says that the wiki check is missing.

## Progress and privacy

All progress is stored in the browser's `localStorage`, separately for PvP, PvE and the seasonal mode. Nothing is sent anywhere. Settings has export and import of a JSON file for backups and moving between devices.

## Deployment

`.github/workflows/deploy.yml` builds the site with fresh data and publishes it to GitHub Pages on every push to `main`, once a day, and on demand. To turn it on, go to the repository's **Settings → Pages** and set **Source** to **GitHub Actions**. If tarkov.dev cannot be reached, the build fails and the previous version stays online.

`.github/workflows/ci.yml` runs lint, type check, tests and a build with sample data on other branches and pull requests.

## Project layout

```
scripts/            data snapshot script (json.tarkov.dev reading, translation, normalization) and its tests
fixtures/raw/       sample data in the raw tarkov.dev format
fixtures/wiki/      sample wiki pages in the wiki's format, for tests and the offline data build
src/data/           data types and loading
src/domain/         quest, hideout and item logic, with tests
src/state/          saved progress (zustand + localStorage), import and export
src/i18n/           Swedish and English texts (sv.ts and en.ts have the same keys)
src/styles/         the eight styles (themes.css) and the layout (app.css)
src/views/          the pages
```

## Credits

Game data comes from [tarkov.dev](https://tarkov.dev), a community project, and from the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com/). The wiki's community content is available under [CC BY-SA](https://www.fandom.com/licensing); the texts the app shows from it (quests that are only on the wiki, event and season rules, notes and differences) keep that license, and the app credits the wiki in its footer. TarkovFieldbook is a fan-made tool and is not affiliated with or endorsed by Battlestate Games. Escape from Tarkov and its content are trademarks and copyright of Battlestate Games.

## License

[MIT](LICENSE)
