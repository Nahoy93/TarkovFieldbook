# TarkovFieldbook

A companion for Escape from Tarkov: quest tracker, hideout planner, a list of items to collect and (soon) interactive maps. In Swedish and English, for both PvP and PvE.

> **På svenska:** TarkovFieldbook är ett hjälpverktyg för Escape from Tarkov. Du väljer fraktion och nivå, bockar av quests och ser direkt vilka som låses upp, med krav, nycklar och belöningar på varje quest. I hideouten ställer du in stationernas nivåer och får en lista över allt du behöver till nästa nivå och till allt som är kvar. Framstegen sparas lokalt i webbläsaren, separat för PvP och PvE.

## Status

Phase 0, the foundation, is in place:

- **Quests**: faction, level and loyalty level (LL) per trader, done and failed marks, automatic unlocking from prerequisites (complete, failed and started) and trader levels, requirements, needed keys and rewards on every card, filters by status, trader and map, Kappa and Lightkeeper progress, and "done, with all earlier quests" for players who start mid-wipe. Since patch 1.1 many side quests also wait for more completed tasks with their trader; the data does not say exactly when, so those are listed separately as "maybe available".
- **Hideout**: set each station's level, see what the next level needs (items, station levels, trader levels, skills) and totals for the next level and for everything left.
- **Items**: one list of items to collect for the hideout and quests, with counts you can fill in or tick off. Found-in-raid items are kept apart.
- **Maps**: an overview of the map data that is already fetched (extracts, transits, bosses, locked doors, hidden stashes, hazards, BTR stops). The interactive map comes in the next phase.
- **Settings**: Swedish or English, eight military-inspired styles, PvP or PvE, export, import and reset of progress.

The visual direction follows the design mockup made at the start of the project.

## Getting started

You need Node.js 22.18 or newer (`.nvmrc` has the version used in CI).

```sh
npm install
npm run dev
```

`npm run dev` first builds the game data if it is missing. It fetches from tarkov.dev, and falls back to the sample data in `fixtures/raw/` when the API cannot be reached. The app then shows a banner saying it uses sample data.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run data` | Fetch fresh game data for PvP and PvE from tarkov.dev |
| `npm run data:fixtures` | Build the game data from the sample data, without network |
| `npm test` | Run the unit and component tests (Vitest) |
| `npm run typecheck` | Type check the app and the scripts |
| `npm run lint` | Lint with oxlint |
| `npm run build` | Build the site into `dist/` |

## Game data

`scripts/fetch-data.ts` reads the static JSON files that [tarkov.dev](https://tarkov.dev) publishes at `json.tarkov.dev` (`regular/` for PvP, `pve/` for PvE) and writes normalized snapshots to `public/data/pvp.json` and `public/data/pve.json`. The app only reads these files, never tarkov.dev directly, so it loads fast and works the same for everyone. (tarkov.dev's GraphQL API has been unavailable since mid-2026; its own site uses the JSON files too.)

Each dataset (tasks, traders, hideout, maps, items) is a document whose records point to each other by id and hold translation keys instead of texts, plus an English language file. The script applies the texts (`scripts/data/translate.ts`), resolves the ids (`scripts/data/json-api.ts`) and normalizes the result (`scripts/data/normalize.ts`). Items are optional: without them the snapshot is still written, with item ids as names. What happened to each dataset, and any ids or texts that could not be resolved, is recorded in `meta.parts`, which the Settings page shows. If the file layout changes so that records are no longer found, the script fails with a summary of the field names it saw. `TARKOV_JSON_URL` can point the script at a mirror.

tarkov.dev has no Swedish game texts, so quest names, item names and objectives are in English. Everything in the interface is translated.

## Progress and privacy

All progress is stored in the browser's `localStorage`, separately for PvP and PvE. Nothing is sent anywhere. Settings has export and import of a JSON file for backups and moving between devices.

## Deployment

`.github/workflows/deploy.yml` builds the site with fresh data and publishes it to GitHub Pages on every push to `main`, once a day, and on demand. To turn it on, go to the repository's **Settings → Pages** and set **Source** to **GitHub Actions**. If tarkov.dev cannot be reached, the build fails and the previous version stays online.

`.github/workflows/ci.yml` runs lint, type check, tests and a build with sample data on other branches and pull requests.

## Project layout

```
scripts/            data snapshot script (json.tarkov.dev reading, translation, normalization) and its tests
fixtures/raw/       sample data in the raw tarkov.dev format
src/data/           data types and loading
src/domain/         quest, hideout and item logic, with tests
src/state/          saved progress (zustand + localStorage), import and export
src/i18n/           Swedish and English texts (sv.ts and en.ts have the same keys)
src/styles/         the eight styles (themes.css) and the layout (app.css)
src/views/          the pages
```

## Credits

Game data comes from [tarkov.dev](https://tarkov.dev), a community project. TarkovFieldbook is a fan-made tool and is not affiliated with or endorsed by Battlestate Games. Escape from Tarkov and its content are trademarks and copyright of Battlestate Games.

## License

[MIT](LICENSE)
