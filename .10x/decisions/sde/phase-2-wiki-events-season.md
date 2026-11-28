# Phase 2 (first part): wiki check, events and the seasonal mode

> Superseded in part by `wiki-only.md`: the data now comes from the wiki alone, so the comparison with tarkov.dev (`wiki-compare.ts`, `Task.diffs`, `GameData.wiki`) is gone. Events, the seasonal mode and the tier counters below still hold.

## What was built

- **Wiki step in the data script** (`scripts/data/wiki.ts`, `wiki-pages.ts`, `wiki-compare.ts`, `wikitext.ts`): after tarkov.dev, `scripts/fetch-data.ts` reads the Escape from Tarkov Wiki through the MediaWiki API (formatversion 2, 50 titles per request, 300 ms pause, generic user agent `quest-data-sync/1.0`, no contact details). Quest pages are found from each task's wiki link (redirects followed). It reads the quest infobox (trader, locations, LL requirement = tier, LL quests = completed tier quests a counter needs, level, previous, Kappa), the Requirements section (level, loyalty, reputation, faction, edition, seasonal mode, other conditions as notes; "Complete the quests:" sub-items when the infobox points there), `{{Seasonal change}}` notes, objectives and rewards; the Events page (running events above the "past events" notice), the current season page (dates, Global Modifiers, Seasonal Quests), the Hideout page (module tables) and the location pages.
- **applyWiki** per mode: drops quests in "Historical content" (33 live), in the seasonal mode drops quests the season cannot obtain (9 live) and the steps it skips; gives every patch 1.1 counter its tier (all 27 counters, 168 quests); adds wiki-only quests of running events and of the season (22 live, `source: 'wiki'`, synthetic `wiki-<slug>` traders where needed); records differences on quests (`Task.diffs`), maps and hideout levels (`GameData.wiki`). Notes: edition, seasonalChange, previous (not in either source), previousAny (with the ids of the quests that are in the snapshot), text.
- **Seasonal mode** (`GameMode 'seasonal'`, `public/data/seasonal.json`): the PvP download cloned and run through the wiki step with the season applied: season quests and events, the season's rules as the season event's `changes`, hideout items without found-in-raid when the wiki says so, map notes.
- **Quest logic** (`src/domain/quests.ts`): a counter with a tier locks the quest until enough quests of that trader tier are marked done (`tier` lock reason with done/needed); a previousAny note whose quests are all in the snapshot locks until one is done (`anyTask`); a previous quest only the wiki names, or a previousAny with quests missing from the data, makes the quest `maybe` (`note`). Dialogue requirements stay `maybe`. Live: 12 maybe quests left, all dialogue.
- **Events** (`src/domain/events.ts`): running events (an ended event is dropped client-side too), days left, events per quest.
- **UI**: Season in the mode pickers (header and Settings); an Event filter in the quest sidebar (all quests, all events, each event) that groups the list under event headers (kind, dates, days left, what it changes, quest count, wiki link); quest cards with event tags, "From the wiki" tag, tier counter chip, wiki notes as requirement chips, seasonal notes, other rewards and a folded "The wiki says otherwise" table; the same table on hideout levels and map cards, seasonal notes on maps, a seasonal no-FIR line in the hideout; a wiki check section in Settings (matched, wiki-only, removed, not in season, without a wiki page, difference counts, or why the wiki is missing); footer credit for the wiki under CC BY-SA.
- **Tests**: parser, compare and apply tests on sample pages (`fixtures/wiki/pages.ts`, a String.raw module so the app's type project can import it), domain tests for tier/anyTask/note, event helper tests, App tests on wiki-applied sample snapshots (PvE served without the wiki to cover the fallback), and the snapshot test logs wiki numbers per mode.

## Deviations from the plan

- Events in PvP and PvE: none run right now per the wiki (the only running one is seasonal-only), so those modes show "No events are running".
- Differences were first only shown; the owner then decided that the wiki goes first (see `wiki-first.md`).

## Tech debt and risks

- The wiki is parsed from wikitext; layout changes on the wiki can hide notes or create false differences. The snapshot test logs counts per mode so a drop shows in the deploy log; a wiki failure never fails the deploy.
- Map extract lists differ a lot between the sources (names and coverage), so map differences are noisy.
- 25 in-game quests have wiki pages but are missing from tarkov.dev; they are added from the wiki since `wiki-first.md`.
- `research/record.ts` and `.github/workflows/research.yml` (live recording to the `research/live-data` branch) were temporary and are removed; the branch is deleted after the merge.
