# Architecture decisions

| Slug | Description | Status |
| --- | --- | --- |
| windows-app | A Tauri shell that shows the site and gives it eight commands; all game logic stays in the site | ADR-001, accepted; being built |

Cross-cutting: the site must keep working in a plain browser and with an older shell. Whatever the shell offers is asked for through `src/desktop/`, never assumed.
