# Windows app: architecture

The design is `.10x/specs/2026-12-17-windows-app-design.md`. The decisions and their alternatives: ADR-001 (a Tauri shell that shows the site), ADR-002 (the site asks the shell by message, through one handle) and ADR-003 (the program updates itself, with a key made once).

- **Boundary:** the shell knows folders, files, keys, notifications and its own updates; the site knows the game. The line between them is the bridge (ten commands and four events, version 1), and it is only added to.
- **Components:** `desktop/core` (find, list, read, watch, which screenshots are old; no window code, tested alone), `desktop/src-tauri` (window, navigation lock, capabilities, keys, notifications, tidying, updates, settings), `desktop/start` (first page: go to the site or say there is no network), `src/desktop` (the site's side of the bridge: the native folder, the raid's status, the game's notifications, the keys, tidying, when an update installs).
- **Data flow:** the game writes a log line → the shell's watcher sees a file grow → `logs` event → the site lists, reads the added bytes, parses and marks the quest, and tells the raid's status. A screenshot → the watcher sees a new name → `shots` event → the site reads the names and places the position → the sync engine writes the shares, and the player's own devices.
- **State:** the shell keeps one small JSON file (chosen folders, whether the site has loaded once, the newer version it heard of and how often it began to install it). Everything else is the site's `localStorage` and IndexedDB in the web view's own profile.
- **Trust:** only `https://nahoy93.github.io/TarkovFieldbook/*` reaches the bridge, by its whole address (ADR-002); names from the site are checked against fixed patterns before any file is opened; reads never leave the two folders; an update is installed only by its signature (ADR-003).
- **Who decides what:** for an update the shell decides what is installed, the site decides when. For tidying the site asks the player and gives the days; the shell picks the files by the game's own name pattern and only ever recycles.
- **Failure modes:** the table in the spec.
