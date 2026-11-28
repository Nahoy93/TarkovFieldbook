# Handoff

## Current handoff (SDE → QA / review)

**Feature:** phase-2-wiki-events-season (see `.10x/decisions/sde/phase-2-wiki-events-season.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`; `npm run data` with network writes three snapshots and logs the wiki numbers per mode.
- In the app: Season in the mode picker keeps its own progress; the Event filter groups quests under each running event with dates, days left and rules; a quest behind a counter shows "Completed LLn <trader> quests: x of y" and unlocks when enough are marked done; "The wiki says otherwise" on quest cards, hideout levels and map cards; Settings lists removed quests and the difference counts.
- With the wiki unreachable (`--no-wiki` or no network to Fandom) the app works and Settings says the wiki check is missing.

**What to review**
- `scripts/data/wiki-pages.ts` parsing against live wiki pages (requirements bullets, seasonal change notes, events page notice).
- `src/domain/quests.ts`: tier counters, `anyTask` and `note` reasons.

## Handoff history

### SDE → QA / review (phase 0 foundation, data source)

**Feature:** phase-0-foundation, data source (see `.10x/decisions/sde/phase-0-foundation.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`.
- The deploy run's "Fetch game data" log: records per kind, unresolved ids, untranslated texts.
- On the published site, Settings → Game data: source tarkov.dev, no failed parts.

**What to review**
- `scripts/data/json-api.ts` key names against the live json.tarkov.dev files.
- `src/domain/quests.ts` handling of `active` requirements.

### SDE → QA / review (phase 0 foundation, GraphQL data source)

**Feature:** phase-0-foundation (see `.10x/decisions/sde/phase-0-foundation.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`.
- In the app: choose faction and level, mark quests done and watch the next ones unlock; "done, with all earlier quests" on a locked quest; hideout levels and the next/all totals; ticking items; PvP and PvE kept apart; language and style switches; export, import and reset in Settings.
- After the first deploy, check Settings → Game data for parts that failed against the live API.

**What to review**
- `scripts/data/queries.ts` field choices against the live tarkov.dev schema.
- `src/domain/quests.ts` handling of `active` requirements.
