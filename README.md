# TarkovFieldbook

A companion for Escape from Tarkov: quest tracker, hideout planner, a list of items to collect and (soon) interactive maps. In Swedish and English, for both PvP and PvE.

> **På svenska:** TarkovFieldbook är ett hjälpverktyg för Escape from Tarkov. Du väljer fraktion och nivå, bockar av quests och ser direkt vilka som låses upp, med krav, nycklar och belöningar på varje quest. I hideouten ställer du in stationernas nivåer och får en lista över allt du behöver till nästa nivå och till allt som är kvar. Framstegen sparas lokalt i webbläsaren, separat för PvP och PvE.

## Status

Phase 0, the foundation, is in place:

- **Quests**: faction and level, done and failed marks, automatic unlocking from prerequisites (complete, failed and started), requirements, needed keys and rewards on every card, filters by status, trader and map, Kappa and Lightkeeper progress, and "done, with all earlier quests" for players who start mid-wipe.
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

`scripts/fetch-data.ts` queries the [tarkov.dev](https://tarkov.dev) GraphQL API and writes normalized snapshots to `public/data/pvp.json` and `public/data/pve.json`. The app only reads these files, never the API directly, so it loads fast and works the same for everyone.

Each list (tasks, traders, hideout stations, maps) is fetched in parts: one required part with fields that must exist, and optional parts for the rest (rewards, keys, objective zones, extracts and so on). If the API schema changes and an optional part stops working, the snapshot is still written and the failure is recorded in `meta.parts`, which the Settings page shows. `TARKOV_API_URL` can point the script at another endpoint.

tarkov.dev has no Swedish game texts, so quest names, item names and objectives are in English. Everything in the interface is translated.

## Progress and privacy

All progress is stored in the browser's `localStorage`, separately for PvP and PvE. Nothing is sent anywhere. Settings has export and import of a JSON file for backups and moving between devices.

## Deployment

`.github/workflows/deploy.yml` builds the site with fresh data and publishes it to GitHub Pages on every push to `main`, once a day, and on demand. To turn it on, go to the repository's **Settings → Pages** and set **Source** to **GitHub Actions**. If tarkov.dev cannot be reached, the build fails and the previous version stays online.

`.github/workflows/ci.yml` runs lint, type check, tests and a build with sample data on other branches and pull requests.

## Project layout

```
scripts/            data snapshot script (tarkov.dev queries, normalization) and its tests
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
