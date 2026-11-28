# Handoff

## Current handoff (SDE → QA / review)

**Feature:** phase-0-foundation (see `.10x/decisions/sde/phase-0-foundation.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`.
- In the app: choose faction and level, mark quests done and watch the next ones unlock; "done, with all earlier quests" on a locked quest; hideout levels and the next/all totals; ticking items; PvP and PvE kept apart; language and style switches; export, import and reset in Settings.
- After the first deploy, check Settings → Game data for parts that failed against the live API.

**What to review**
- `scripts/data/queries.ts` field choices against the live tarkov.dev schema.
- `src/domain/quests.ts` handling of `active` requirements.

## Handoff history

(none)
