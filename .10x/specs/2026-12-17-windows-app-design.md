# The Windows app: design

**Date:** 17 Dec 2026 · **Feature:** `windows-app` · **Asked by:** the owner (project thread "Gör om appen till en Windows-app")

## What the owner asked for

The whole app as it is now, as a Windows app that follows the game's log folder and its screenshots without setting off the anti-cheat. Sharing progress, the position and the chat must work in the app. The app may be redone freely; improvements are put to the owner first; technology choices may be shown.

## What is built without asking (the conversion itself)

1. An installer for Windows 10 and 11 (`TarkovFieldbook`, per user, no administrator).
2. The whole app, always the newest: the window shows the published site.
3. The game's Logs folder and its Screenshots folder are found by the app (BSG's launcher and Steam; Documents also when OneDrive moved it); the player picks a folder only when that fails.
4. Logs and screenshots are followed for as long as the app runs, also behind the game, with no permission question at each start.
5. Share, sync, the position and the chat work as on the site, against the same server (the origin is the site's own).
6. The Morse keys of the browser add-on (Ctrl+Shift+1, 2, 3) work in the game without the add-on.
7. The hideout's countdowns and the chat tell with Windows notifications.
8. The site in a browser and on a phone stays as it is.

Everything else is an improvement and waits for the owner's tick on the page "TarkovFieldbook som Windows-app" (15 proposals, W1 to W15, in the artifact's `picks` collection).

## Shape

```
desktop/                      the Windows app (Tauri 2, Rust)
  core/                       plain Rust, no window: finds the folders, lists and reads them, sees changes
  src-tauri/                  the shell: window, what the site may ask for, keys, notifications
  start/                      the page the window opens with: goes to the site, or says there is no network
  e2e/                        runs the built shell against made-up game folders (Linux here, Windows in CI)
src/desktop/                  the site's side: talks to the shell, and makes its folders look like the browser's
```

The shell loads `https://nahoy93.github.io/TarkovFieldbook/` and gives that address, and no other, a small set of commands (Tauri capability `remote.urls`). All game logic stays in TypeScript in the site: the shell does not parse a log line. So a new log format, a new feature or new game data reaches the Windows app with the next deploy of the site, and the shell is released only when its own code changes.

### What the shell gives the site (bridge, version 1)

| Command | Does |
| --- | --- |
| `bridge_hello` | The shell's version and bridge version, the folders it found or was given, whether the game keys are on. Marks that the site has loaded once. |
| `bridge_find(kind)` | Looks for the folder again. |
| `bridge_pick(kind)` | The system's folder dialog; the choice is remembered. `kind` is `logs` or `shots`. |
| `bridge_list(kind, session?, stamp?)` | `logs`: the session folders (`log_*`), or one session's `.log` files with their sizes. `shots`: the names of the `.png` files. Answers "same" when nothing changed since `stamp`. |
| `bridge_read(session, file, from)` | Text of one `.log` file of one session from a byte offset, up to 1 MiB, cut at a line end. |
| `bridge_watch(channel)` | Pushes `logs`, `shots` and `key` events when something changed, so the site need not rely on timers that a hidden page slows down. |
| `bridge_keys(on)` | Registers or releases the three game keys; says which were taken by another program. |
| `bridge_notify(title, body, tag)` | A Windows notification. |

Nothing else of Tauri is open to the site: no file system, shell, HTTP or window commands. The site reaches the commands only from `https://nahoy93.github.io/TarkovFieldbook/*`; other addresses open in the default browser.

### How the site uses it

`src/app/logsFolder.ts` already hides the browser's folder handles behind `LogsFolder`. In the Windows app a native folder takes its place: `values()` lists through the bridge, a log file's `text()` keeps what it read and asks only for the bytes added since, and the permission is always granted. `followLogs`, `followShots`, the import and the live marking work on it unchanged; they also look when the shell says something changed.

### Rules that keep the app clear of the anti-cheat

- Never touch the game's process: no handle, no memory, no module list, and no question to Windows whether it runs. Whether a session is going on is read from the log files alone.
- Read only: the `.log` text files under `Logs\log_*`, and the names of the screenshots. Files are opened for reading with full sharing and closed after each read. Nothing is written in the game's folder.
- No input to the game, no screen capture, no window on top of it (never `always_on_top`, no transparent click-through window).
- Global keys through `RegisterHotKey` (and the pressed key's own state for its release), never a keyboard hook.
- Installed per user under `%LOCALAPPDATA%\TarkovFieldbook`; nothing is run from a temporary folder while a session is going on.
- No network code in the shell: only the web view talks to the network.

BSG's licence (4.3.4) forbids outside software that "collects information" from the game and BSG approves no tools; the owner has been told that nobody outside BSG can promise this is allowed, and that log readers have been used for years with no known ban wave.

## Failure modes

| What | Then |
| --- | --- |
| No network at the first start | The start page says so and offers to try again. After the first load the service worker serves the saved copy. |
| The site is down | The saved copy shows (service worker); the app's own "offline" and "old data" notes apply. |
| The game folder is not found | The app says so and offers the folder dialog; the choice is remembered. |
| A log file is replaced or shrinks | The read starts again from the file's start. |
| The Screenshots folder does not exist yet | It is followed once it appears. |
| A game key is taken by another program (the add-on in Chrome) | The chat names the key that could not be taken. |
| An older shell meets a newer site | The site asks `bridge_hello` for the bridge version and hides what the shell cannot do. A newer shell release is offered. |
| The page reloads (a new version of the site) | The shell keeps its folders; the page asks again and goes on following (the flags are in `localStorage` as before). |

## Testing

- `desktop/core`: unit tests with made-up folders (finding, listing, reading from an offset, cut lines, names that try to leave the folder, change detection). They run on Linux and Windows.
- The site: Vitest with a made-up bridge (the native folder behaves like the browser's; following goes on after a reload; keys and notifications).
- `desktop/e2e`: the built shell, driven through WebDriver, against a local copy of the site and made-up game folders: a quest finished in the log is marked; a new screenshot puts the position on the map. On Linux in this sandbox and in CI; on `windows-latest` in CI with the real WebView2, with pictures.
- Not testable from here: the game itself. The owner's first run with real Tarkov is the last check, with a list of what to look at.

## Release

`desktop.yml` builds the NSIS installer on `windows-latest`. On the working branch the installer and the test pictures go to a draft release only the owner sees. A push to `main` that changes the shell publishes `desktop-v<version>`; the site offers the download and tells an older shell that a newer one is out. The installer is not signed with a bought certificate: Windows warns the first time (proposal W14). Self-update is proposal W12.

## Decided, and open

The owner chose Tauri showing the site (card in the thread, 17 Dec 2026). Open: the 15 improvements.
