# The Windows app: design

**Date:** 17 Dec 2026 · **Feature:** `windows-app` · **Asked by:** the owner (project thread "Gör om appen till en Windows-app")

This is the design as it was built. Where it differs from what was first written here (the bridge's transport, the commands added for the chosen improvements, the one network exception), the reason is in ADR-002 and ADR-003.

## What the owner asked for

The whole app as it is now, as a Windows app that follows the game's log folder and its screenshots without setting off the anti-cheat. Sharing progress, the position and the chat must work in the app. The app may be redone freely; improvements are put to the owner first; technology choices may be shown.

## What the owner chose

- **Technology** (card, 17 Dec 2026): a Tauri program that shows the published site, over a built-in copy of the site and over Electron (ADR-001).
- **Improvements** (page "TarkovFieldbook som Windows-app", 15 proposals): W1, W2, W3, W6, W7, W8 and W12. Not chosen, and not built: W4, W5, W9, W10, W11, W13, W14, W15.

## The base (the conversion itself)

1. An installer for Windows 10 and 11 (`TarkovFieldbook-setup.exe`, per user, no administrator).
2. The whole app, always the newest: the window shows the published site.
3. The game's Logs folder and its Screenshots folder are found by the app (BSG's launcher and Steam; Documents also when OneDrive moved it); the player picks a folder only when that fails, and the choice is remembered.
4. Logs and screenshots are followed for as long as the app runs, also behind the game, with no permission question at each start.
5. Share, sync, the position and the chat work as on the site, against the same server (the origin is the site's own).
6. The Morse keys of the browser add-on (Ctrl+Shift+1, 2, 3) work in the game without the add-on.
7. The hideout's countdowns and the chat tell with Windows notifications.
8. The site in a browser and on a phone stays as it is: what is new for the Windows app shows only there (`inShell()`).

## The chosen improvements

| | What | How |
| --- | --- | --- |
| W1 | The right map and game mode choose themselves | The site reads the raid's location and the session's mode from the log lines it already follows (`src/desktop/game.ts`). The map page changes map when it is open on another one; a location the app does not know is asked for once. Can be turned off. |
| W2 | The raid shows in the app, and the position goes when it ends | A status in the top bar (queueing, loading, in raid, with a clock since the raid began). When the log says the raid ended, the position is taken off the map and out of the friends' shares at once. |
| W3 | Windows notifications of what happens in the game | Five events, a switch each: match found, raid starts, quest done or failed, sold on the Flea Market, insurance returned. Shown when the app is not in front. |
| W6 | Old position screenshots tidied away | Off until the player chooses a number of days. The shell counts first and the app asks before the first move; files go to the recycle bin (`bridge_tidy`), never deleted, and only files whose name has a position in the game's format. |
| W7 | A Morse key of the player's own that works in the game | A held key (short is a dot, long a dash) and a send key, registered like the fixed three. Only keys that type nothing are taken from other programs. The shell times the press itself. |
| W8 | The position on the player's own devices | The device that follows the screenshots writes the position, encrypted, to a record of its own beside the sync record (its address and key derived from the sync link's secret); the other devices of that sync show it. The sync server is unchanged. A switch under Share and sync. |
| W12 | The program updates itself | ADR-003. At a start with the game silent a newer version installs by itself; with the game on it is offered. Signed, from this repository's releases. |

## Shape

```
desktop/                      the Windows app (Tauri 2, Rust)
  core/                       plain Rust, no window: finds the folders, lists and reads them, sees changes, picks old screenshots
  src-tauri/                  the shell: window, what a page may ask for, keys, notifications, updates
  start/                      the page the window opens with: goes to the site, or says there is no network
  e2e/                        the built shell, driven through WebDriver, with a pretend game on disk (Linux and Windows)
  ci/                         what the workflow runs: the promises check, the release and its signature, the update key
src/desktop/                  the site's side: talks to the shell, and makes its folders look like the browser's
```

The shell loads `https://nahoy93.github.io/TarkovFieldbook/` and gives that address, and no other, a small set of commands (Tauri capability `remote.urls`). All game logic stays in TypeScript in the site: the shell does not parse a log line. So a new log format, a new feature or new game data reaches the Windows app with the next deploy of the site, and the shell is released only when its own code changes.

### What the shell gives the site (bridge, version 1)

The shell puts one object on every page before the page's own scripts run: `window.__tfbShell.invoke(command, args)`, which asks for the shell's command `bridge_<command>` and nothing else (ADR-002). The site never imports Tauri's own library.

| Command | Does |
| --- | --- |
| `hello` | The shell's version and the bridge's (`api`), the two folders as it knows them, the keys it holds, what it knows of a newer version. Marks that the site has loaded once. |
| `find(kind)` | Looks for the folder again. |
| `pick(kind)` | The system's folder dialog; the choice is remembered. `kind` is `logs` or `shots`. |
| `list(kind, session?, stamp?)` | `logs`: the session folders (`log_*`), or one session's `.log` files with their sizes. `shots`: the names of the `.png` files. Answers `same` when nothing changed since `stamp`. |
| `read(session, file, from)` | Text of one `.log` file of one session from a byte offset, up to 1 MiB, cut at a line end. |
| `watch(logs, shots)` | Starts telling when something changed, so the site need not rely on timers that a hidden page slows down. |
| `keys(want)` | Takes or gives back the fixed three keys and the player's own two; says which it got, which another program has, and which it refuses to take from other programs. |
| `notify(title, body?)` | A Windows notification. At most a few a minute. |
| `tidy(days, dry)` | Counts (`dry`) or moves to the recycle bin the position screenshots older than `days`. |
| `update(act)` | `look`: what the shell knows; `check`: ask GitHub; `install`: download, check the signature, run the installer. |

What happens reaches the page as `tfb-shell` events on the window: `{t:'logs'}`, `{t:'shots'}`, `{t:'key', id, down, at}`, `{t:'update', version}`. A command that cannot be done answers with a short word (`no-folder`, `not-found`, `io`, `bad-name`, `bad-days`, `too-many`, `off`, `no-update`, `busy`, `failed`).

Nothing else of Tauri is open to any page: no file system, shell, HTTP or window commands, and no plugin's commands. The site reaches the bridge only from `https://nahoy93.github.io/TarkovFieldbook/*`; other web addresses open in the default browser, and the window goes nowhere else.

### How the site uses it

`src/app/logsFolder.ts` already hides the browser's folder handles behind `LogsFolder`. In the Windows app a native folder takes its place: `values()` lists through the bridge, a log file's `text()` keeps what it read and asks only for the bytes added since, and the permission is always granted. `followLogs`, `followShots`, the import and the live marking work on it unchanged; they also look when the shell says something changed. `src/desktop/` holds the rest: the shell's state, the raid's status, the game's notifications, tidying, the keys and the updates.

### Rules that keep the app clear of the anti-cheat

- Never touch the game's process: no handle, no memory, no module list, and no question to Windows whether it runs. Whether a session is going on is read from the log files alone.
- Read only: the `.log` text files under `Logs\log_*`, and the names of the screenshots. Files are opened for reading with full sharing and closed after each read. Nothing is written in the game's folder.
- No input to the game, no screen capture, no window on top of it (never `always_on_top`, no transparent click-through window).
- Global keys through `RegisterHotKey` (and the held Morse key's own state for its release), never a keyboard hook.
- Installed per user under `%LOCALAPPDATA%\TarkovFieldbook`. Nothing of the program runs from a temporary folder but an update's installer, which the program starts by itself only when the game's logs have been silent for ten minutes.
- The shell itself talks to the network for one thing: to update itself, from this repository's releases, when it was built with the key for it (ADR-003). Everything else is the web view's own traffic, as in a browser.
- One thing beyond reading, off until the player turns it on: old position screenshots in the Screenshots folder (under Documents, not in the game's folder) are moved to the recycle bin.

`desktop/ci/promises.mjs` looks for breaches of these rules in the source on every run of the workflow.

BSG's licence (4.3.4) forbids outside software that "collects information" from the game and BSG approves no tools; the owner has been told that nobody outside BSG can promise this is allowed, and that log readers have been used for years with no known ban wave.

## Failure modes

| What | Then |
| --- | --- |
| No network at the first start | The start page says so and offers to try again. After the first load the service worker serves the saved copy. |
| The site is down | The saved copy shows (service worker); the app's own "offline" and "old data" notes apply. |
| The game folder is not found | The app says so and offers the folder dialog; the choice is remembered. A chosen folder that is gone falls back to looking again. |
| A log file is replaced or shrinks | The read starts again from the file's start. |
| The Screenshots folder does not exist yet | It is followed once it appears. |
| A game key is taken by another program (the add-on in Chrome) | The chat names the key that could not be taken. |
| An older shell meets a newer site | The site asks `hello` for the bridge version and uses only what that version has. |
| The page reloads (a new version of the site) | The shell keeps its folders; the page asks again and goes on following (the flags are in `localStorage` as before). |
| A screenshot cannot be recycled | It stays where it is: nothing is ever deleted outright. |
| GitHub does not answer, or there is no release | The program asks again later; nothing shows. |
| An update's signature does not fit, or the installer fails | Nothing is installed; the app says so. It tries by itself at most twice per version, then shows where to download it by hand. |
| The update key's password is lost | No release can be signed, and installed programs can never update themselves again: the next version is installed by hand (`desktop/README.md`). |

## Testing

- `desktop/core` and `desktop/src-tauri`: unit tests with made-up folders (finding, listing, reading from an offset, cut lines, names that try to leave the folder, change detection, the keys a player may choose, which screenshots are old, when a version is newer). They run on Linux and Windows.
- The site: Vitest with a made-up shell (the native folder behaves like the browser's; following goes on after a reload; the raid's status; the notifications; tidying; when an update installs by itself).
- `desktop/e2e`: the built shell, driven through WebDriver, against this checkout's site and a pretend game: the bridge and its limits, a raid played from the logs, two players' apps that share, see each other on the map and chat, keys pressed with another program in front, old screenshots tidied, and the update's decisions with a pretended installer. On Linux and on `windows-latest`.
- `desktop/e2e/installer.mjs`, on Windows only: an installed older version updates itself to a newer one with real installers and a key made for the run, and refuses an installer that was changed and a release that claims another version than was signed.
- `desktop/ci/ci.test.mjs`: the update key is made once and locked, a release's signature checks out by a second implementation, and a release is made only from main, of a version that has none.
- Not testable from here: the game itself. The owner's first run with real Tarkov is the last check, with a list of what to look at.

## Release

`.github/workflows/desktop.yml` builds the NSIS installer on `windows-latest`; every run keeps it as an artifact to try. A release (`desktop-v<version>`) is made from `main` alone, when that version has no release yet and the update key exists: the last job signs the installer, checks the signature a second time, and publishes the installer with `latest.json`, first as a draft so it is never seen half done. The key is made once by `.github/workflows/desktop-key.yml` (ADR-003). Before the key exists, a release that does not update itself can be made by hand. The installer is not signed with a bought certificate: Windows warns the first time (proposal W14, not chosen).
