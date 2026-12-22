# The Windows app

The owner's ask of 17 Dec 2026: "… göra om hela appen som den är nu till en Windows-app som kan följa loggarna i spelmappen och skärmdumparna utan att trigga anti-fuskprogrammet? Du får göra om appen hur du vill och komma med förbättringar men dra dem med mig först då. Du får också visa mig teknikval om det behövs. Att dela framsteg, position och chatta ska också fungera i appen."

The owner chose "Tauri som visar sidan" on a card, and ticked seven of fifteen improvements on the page "TarkovFieldbook som Windows-app": W1, W2, W3, W6, W7, W8 and W12. Those are built as the page worded them; the other eight are not. The design is `.10x/specs/2026-12-17-windows-app-design.md`; the decisions are ADR-001, ADR-002 and ADR-003; how to use, build and release it is `desktop/README.md`.

## What was built

**The program** (`desktop/`, a Cargo workspace, Rust pinned in `rust-toolchain.toml`):

- **`core`** (crate `fieldbook-core`, no window code): finds the game's Logs folder for BSG's launcher and for Steam and the Screenshots folder in Documents (`find.rs`); lists sessions, a session's logs with sizes and the screenshots' names, each listing with a stamp (`list.rs`); checks every name from the site against the game's own patterns (`names.rs`); reads a log from an offset in whole lines, at most 1 MiB a time, opened for reading with full sharing and closed again (`read.rs`); sees changes by comparing stamps once a second (`watch.rs`); says which position screenshots are old, by the day in the name and the file's own time together (`tidy.rs`); keeps one small settings file (`settings.rs`).
- **`src-tauri`** (the shell): one window that may show only the start page and the site, with every other web address handed to the browser and anything else dropped (`site.rs`, `lib.rs`); the bridge's ten commands (`bridge.rs`) and how the page is told of events (`shell.rs`, `page.js`); the Morse keys through `RegisterHotKey` (`keys.rs`); the recycle bin (`tidy.rs`); the update (`update.rs`). Plugins: single instance, window state, notification, global shortcut and, on Windows, the updater. The site gets the bridge through `capabilities/site.json`, by its whole address; the start page gets one command of its own.
- **`start`**: the first page. It goes to the site, or says there is no network and offers to try again; after a first load the site's service worker makes it start without one.

**The site's side** (`src/desktop/`, used only when a shell is there, `inShell()`):

- `bridge.ts` (the handle, `ask`, `onShell`, the answers' shapes), `state.ts` (version, folders, which keys work), `setup.ts` (hello, folders, keys, tidying, updates, the first offer to follow the game), `prefs.ts` (this computer's choices, in `tarkovfieldbook.desktop`), `testing.ts` (a shell in memory for the tests).
- **The base:** `src/app/logSource.ts` gives one way to read logs for both the browser's folder and the shell, from where the last read stopped; `logs.ts`, `live.ts` and `shots.ts` follow through it, and the shell's `logs` and `shots` events make them look at once, also behind the game. `timers.ts` shows Windows' own notifications through the shell. The texts that speak of the browser read differently in the app (`desktop.instead` in both languages, `shellTexts` in `src/i18n/index.ts`).
- **W1, W2, W3** (`src/app/raid.ts`, `src/desktop/game.ts`, the raid chip in `src/App.tsx`): the raid's state from the log (a map loads, looking for a match, match found, countdown, in the raid, and back to idle when it is over), a clock from the raid's start, the map and the game mode chosen by themselves (the map page changes map only while it is open on another one), the position taken off the map and out of the shares when the raid is over, and five notifications with a switch each (match found, raid starts, quest done or failed, sold on the Flea Market, insurance returned), shown when the app is not in front.
- **W6** (`src/desktop/tidy.ts`, `desktop/core/src/tidy.rs`, `desktop/src-tauri/src/tidy.rs`): off until a number of days is chosen; the app asks before the first files go, with their count; the site gives only the days, the shell picks the files (only names with a position, only in the Screenshots folder, at most 2000 in one run) and recycles them through the `trash` crate, which leaves a file alone when it cannot be recycled.
- **W7** (`src/desktop/keys.ts`, `desktop/src-tauri/src/keys.rs`): the three fixed keys (Ctrl+Shift+1, 2, 3) and a held Morse key and a send key of the player's own, all registered with Windows; a key that types a character is never taken from other programs. The release of the held key is seen by asking for that one key's state every few milliseconds while it is down (`GetAsyncKeyState`, the one `unsafe` call), and press and release are stamped by the shell's clock. Taken only while the player chats with someone, with a switch.
- **W8** (`src/sync/spot.ts`, the map page, Dela och synka): the computer that plays writes its position into a small encrypted record whose address, token and key are each a hash of the key of the player's own sync record; the other devices read it while their map shows (or get a link to the right map). The server needed no change and cannot read it. On when sync is on, with a switch.
- **W12** (`src/desktop/update.ts`, `desktop/src-tauri/src/update.rs`): the shell asks this repository's latest release four seconds after its start and every six hours, and installs only an installer signed with the key built into it, for the very version the answer names. The site decides when: by itself at a start when the game's log has been silent for ten minutes and no raid or queue shows, at most twice per version; otherwise a banner with a button. A program built without a key asks nobody.

**For the site in a browser nothing visible changes.** Under the hood three things do, since the code is shared: a followed log is read from where the last read stopped instead of whole; the newest session is found by the time in its folder's name (the game writes the hour without a leading zero, so 9 o'clock sorted after 18); and on a first visit the game data is asked for once more when the service worker takes over, so one visit is enough to start without a network. The content policy gained a test that it never names the shell's own addresses (`scripts/policy.test.ts`, ADR-002).

**Build, tests and release in GitHub** (`.github/workflows/desktop.yml`, `desktop-key.yml`, `desktop/ci/`, `desktop/e2e/`): see `.10x/decisions/devops/windows-app.md` and `.10x/decisions/qa/windows-app.md`.

## Deviations from the first design

- **Ten commands, not eight:** `tidy` (W6) and `update` (W12) came with the owner's ticks.
- **How a call travels** was turned round (ADR-002): the first design let the site call Tauri's own address and refused everything in the end-to-end test, because such a call carries the origin alone. The site's policy now blocks that address on purpose and the call goes as a message with the page's whole address.
- **The shell does talk to the network, for one thing:** the first rule said it never does. W12 made the exception, behind a key and a fixed address (ADR-003); without the key the old rule holds.
- **Signing is its own step:** the installer is built with no secret at hand; a separate job in the GitHub environment `release` signs it and checks the signature a second way before anything is published.
- **The key is made by a workflow, not by the owner on a computer:** the private half is kept in the repository locked by a password that only GitHub and the owner hold, so the owner pastes one password once and handles no key file.
- **No hint on the site.** A section in the settings that told visitors in a browser on Windows that the app exists was written and taken out again before the pull request: the owner had not been asked, and before a first release its link led to an empty list. Inside the program, the link to new versions goes to the list of releases and not to `.../releases/latest`, which answers "not found" until something is released.

## After the key was made (22 Dec 2026)

The owner merged the pull request (#25) and made the update key. The run that was to release version 0.1.0 failed in its tests and released nothing: two sets of tests had only ever run in a repository without a key (`.10x/reviews/2026-12-22-qa-report.md`, findings 8 and 9). What changed:

- `desktop/ci/ci.test.mjs` takes the key out of its copy of the configuration, so it tests the making of a key the same way before and after the repository has one.
- `desktop/e2e/run.mjs` builds the program for the tests without the key and stops if the built program holds it.
- `desktop/src-tauri/src/update.rs`, in the tests' flavour only (`e2e`): the program asks for a newer version only at the address a test gives it, and never GitHub. The program players get is the same code as before.
- `desktop/ci/release.mjs` asks the built program whether it holds the key (`holdsKey`): a release must, a build to try out must not. `desktop/e2e/installer.mjs` asks its two installers' programs the same about the key of that run.
- `desktop/e2e/installer/update.test.mjs` has a fifth test: the installed test build, given no address, asks nobody.

The owner merged this as #26 the same evening, and the run on `main` released version 0.1.0 (`desktop-v0.1.0`), signed. The next release is made by raising `version` in `desktop/Cargo.toml`.

## Trade-offs, debts and risks

- **The game itself was never run.** Everything about its logs comes from the site's existing parser, the owner's earlier log lines and what TarkovMonitor documents; the pretend game in the tests writes the same lines. The owner's first run is the real test.
- **`Init: pstrGameVersion`** is assumed to be the first line that tells a new game start; a game update that renames it only delays the raid chip, the quests still follow.
- **Quests finished before following began** are not marked by themselves: "Läs loggarna" in the settings reads the old sessions, as on the site.
- **A friend sees a position up to about 20 seconds late** (the share is polled, as on the site); the player's own devices within a few seconds while their map shows.
- **Windows' "do not disturb"** hides notifications during a full-screen game unless the player allows the app through; the app cannot know. A click on a notification does not bring the app forward.
- **The installer is not code-signed** (W14 was not chosen): Windows warns at the first install. Updates are checked by our own signature and install without the warning.
- **The update key cannot be replaced** in programs already installed. Losing its password means those never update themselves again (ADR-003, `desktop/README.md`).
- **`trash` is pinned to `=5.4.2`**: the one crate that changes a file that is not the app's own, so a new version is read before it is taken.
- **The newer program in the installer test loads the published site** for a moment from GitHub's runner: it is the release configuration that is under test. Every other test stays on the loopback.
- **Layout notes left as they were:** at 1280 px the banners (offline, update) and the map panel's tabs come close; a toast can cover the bottom buttons for a few seconds.
- **`ws`** is a development dependency of `desktop/` only, for the pretend sync server in the end-to-end tests.

## Tests

- Vitest: 537 (the site, with the shell in memory).
- Rust: 46 in `core`, 20 in the shell, on Linux and Windows.
- `desktop/ci/ci.test.mjs`: 16 (the key, the signature, the release, when a release is made, whether a built program holds the key).
- End to end, in the built program: 51 in 13 suites on Linux here and on GitHub, the same on Windows on GitHub, and 5 more there with real installers.
