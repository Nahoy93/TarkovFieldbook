# Windows app: architecture

The design is `.10x/specs/2026-12-17-windows-app-design.md`; the decision and its alternatives are `.10x/adrs/001-windows-app-shell-shows-the-site.md`.

- **Boundary:** the shell knows folders, files, keys and notifications; the site knows the game. The line between them is the bridge (eight commands, version 1), and it is only added to.
- **Components:** `desktop/core` (find, list, read, watch; no window code, tested alone), `desktop/src-tauri` (window, navigation lock, capability, keys, notifications, settings), `desktop/start` (first page: go to the site or say there is no network), `src/desktop` (the site's side of the bridge and the native folder).
- **Data flow:** the game writes a log line → the shell's watcher sees a file grow → `logs` event → the site lists, reads the added bytes, parses and marks the quest. A screenshot → the watcher sees a new name → `shots` event → the site reads the names and places the position → the sync engine writes the shares.
- **State:** the shell keeps one small JSON file (chosen folders, whether the keys are on, whether the site has loaded once). Everything else is the site's `localStorage` and IndexedDB in the web view's own profile.
- **Trust:** only `https://nahoy93.github.io/TarkovFieldbook/*` reaches the bridge; names from the site are checked against fixed patterns before any file is opened; reads never leave the two folders.
- **Failure modes:** the table in the spec.
