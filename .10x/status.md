# Status

## Current phase

Phase 3: our own interactive maps with the active quests' places and guide pictures, and the places the guides' map pictures mark. Built on the branch `feature/quest-map` (local); results and screenshots sent to the owner, merge to `main` after their answer (direct-to-main per phase).

## Tasks

| Task | Owner | Status |
| --- | --- | --- |
| Phase 0: foundation (scaffold, data script, logic, i18n, themes, CI, Pages) | SDE | Done, live |
| Phase 1: trader loyalty levels and the "maybe" list | SDE | Done, live |
| Phase 2: events, seasonal mode, game data from the wiki alone | SDE | Done, live |
| Delete the leftover remote branches `research/wiki-only`, `research/live-data`, `research/wiki-events-maps` (the sandbox gets 403) | Owner | Asked |
| Phase 3: interactive maps (Leaflet, the wiki's map pictures and markers, pins and guide pictures for active quests) | SDE | Done, waiting for the owner's look |
| More quest places from the wiki's "marked on map" pictures (registration against the base map in GitHub Actions) | SDE | Done on `feature/quest-map`: 199 places checked by eye for 125 quests (`scripts/data/guide-places.json`); waiting for the owner's answer before main |
| Refresh the guide places now and then (`scripts/guide-places/README.md`, run by hand; new guide pictures get no places until then) | SDE | Later, if the owner wants it |
