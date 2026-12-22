# TarkovFieldbook for Windows

The site as a program of its own on Windows 10 and 11. Its window shows the published site, always the newest version, and gives it what a browser cannot: the game's log and screenshot folders without a question at each start, Morse keys that work while the game has the focus, and Windows' own notifications. Everything about the game is still worked out by the site's own code; the program only finds, lists and reads.

## For players

Download `TarkovFieldbook-setup.exe` from the [releases](https://github.com/Nahoy93/TarkovFieldbook/releases) and run it. The installer is not signed with a bought certificate, so Windows warns the first time: choose "More info" and then "Run anyway". The program is installed for your account only (no administrator), gets an entry in the Start menu, and is removed like any other program.

- **The first start needs a network.** After that the program also starts without one, with the version of the site it loaded last.
- **It finds the game's folders by itself**, for BSG's launcher and for Steam: the Logs folder in the game's own folder, and Documents › Escape from Tarkov › Screenshots (also when OneDrive moved Documents). When it cannot, you choose the folder once under Settings, and it is remembered.
- **It follows the game for as long as it runs**, also behind the game: finished and failed quests are ticked off, the map and the game mode follow the raid, and each screenshot puts you on the map.
- **The Morse keys work in the game** without the browser add-on: Ctrl+Shift+1 is a dot, Ctrl+Shift+2 a dash and Ctrl+Shift+3 sends. A key of your own can be chosen in the chat's settings; it must be one that types nothing (F1 to F24, the number pad, Insert, Home, End, Page Up, Page Down, Pause or Scroll Lock), because the program takes the key from every other program while it runs.
- **Its memory is its own.** The program does not share progress with your browser: move it with a sync link or a backup file (Settings), as between two devices.
- **Updates.** The site inside is always the newest. The program itself updates when a release says so: at its start, when the game has been silent for ten minutes, a newer version is installed and the program starts again. With the game running it only tells you, and installs when you click. A switch in Settings turns that off. A build made before the update key existed (see below) does not update itself and says so.

## What the program does, and what it never does

Escape from Tarkov runs with an anti-cheat (BattlEye), and Battlestate Games approves no outside tools. Nobody outside BSG can promise that a tool is allowed; what a tool can do is stay far away from the game. This one does, by these rules, and `ci/promises.mjs` looks for breaches in the source on every run of the workflow.

- **It never touches the game's process.** It opens no handle to it, reads no memory, lists no modules, and does not even ask Windows whether the game is running. Whether a raid is on is read from the logs alone.
- **It reads two things:** the text of the `.log` files under the game's `Logs\log_*` folders, and the *names* of the files in the Screenshots folder (the game writes your position into each name). The pictures themselves are never opened. Files are opened for reading with full sharing and closed after each read.
- **It writes nothing in the game's folder.**
- **It sends the game nothing:** no keys, no clicks.
- **It takes no picture of the screen and draws nothing over the game:** no overlay, no window that stays on top.
- **Keys are asked of Windows one by one**, the ordinary way (`RegisterHotKey`): Windows then tells the program when that one key is pressed. Nothing listens to the keyboard as a whole. While your own Morse key is held down, the program asks Windows whether that one key is still down, to time the press.
- **It is installed for your account**, under `%LOCALAPPDATA%\TarkovFieldbook`, and does not run from a temporary folder.

Two things go beyond reading, and both are yours to turn on or off:

- **Old screenshots.** Turned on in Settings with a number of days, the program moves screenshots older than that to the recycle bin: only files whose name has a position in the game's own format, only in the Screenshots folder (which is under Documents, not in the game's folder), and never deleted for good. It asks before the first ones go.
- **Updating itself.** For this alone the program, and not just the page in it, talks to the network: it asks this repository's releases on GitHub whether a newer version is out, and downloads its installer. The installer is run only when its signature fits the key the program was built with and names the version it claims to be. During an update the installer runs from a temporary folder for a moment, as every installer does; the program starts one by itself only when the game's logs have been silent for ten minutes.

## How it is made

```
core/        plain Rust, no window: finds the two folders, lists and reads them, sees changes, picks the old screenshots
src-tauri/   the program (Tauri 2): the window, where it may go, what a page may ask for, keys, notifications, updates
start/       the page the window opens with: it goes to the site, or says that there is no network
e2e/         end-to-end tests: the real program, driven through WebDriver, with a pretend game on disk
ci/          what the workflow runs: the promises check, the release and its signature, the update key
```

The site's side is `src/desktop/` in the repository: it finds out at run time whether it is in the program (`inShell()`), and then takes its folders, keys and notifications from the program instead of the browser. The design is in `.10x/specs/2026-12-17-windows-app-design.md`, and why it is built this way in `.10x/adrs/`.

**The window** shows `https://nahoy93.github.io/TarkovFieldbook/` and the program's own start page, nothing else: any other web address opens in your browser (`src-tauri/src/site.rs`).

**The bridge.** Only pages at the site's address may ask the program for anything, and only for these ten things (`src-tauri/capabilities/site.json`, `src-tauri/src/bridge.rs`). No command of Tauri itself or of its plugins is open to any page.

| The site asks | The program |
| --- | --- |
| `hello` | says its version, the two folders as it knows them, the keys it holds and what it knows of a newer version |
| `find`, `pick` | looks for a folder again, or lets the player choose one in Windows' own dialog |
| `list` | lists the sessions, one session's log files with their sizes, or the screenshots' names |
| `read` | gives the text of one log file from a byte offset, at most 1 MiB, cut at a line end |
| `watch` | starts telling when the logs or the screenshots changed |
| `keys` | takes or gives back the Morse keys, and says which it got |
| `notify` | shows a Windows notification |
| `tidy` | counts, or moves to the recycle bin, the screenshots older than a number of days |
| `update` | says what it knows of a newer version, asks GitHub, or installs it |

Every name that comes from the site is checked against the game's own patterns before it meets the file system (`core/src/names.rs`), so a page gone wrong can read the game's log text and the screenshots' names and nothing else. What happens in the game reaches the page as `tfb-shell` events (`logs`, `shots`, `key`, `update`). The bridge has a version (`api` in `hello`) and is only added to, since an installed program may be older than the site it shows.

**The program keeps** one small file, `settings.json` in `%LOCALAPPDATA%\io.github.nahoy93.tarkovfieldbook`: the folders the player chose, whether the site has loaded once, and the newer version it has heard of. The site's own memory (progress, settings) is the web view's, in the same folder.

## Working on it

You need Rust (the version in `rust-toolchain.toml`; rustup installs it by itself), Node.js 22.18 or newer, and on Linux the packages Tauri needs (`libwebkit2gtk-4.1-dev` and friends: the list is in `.github/workflows/desktop.yml`). All commands run here in `desktop/`, after `npm ci` here and in the repository's root.

| Command | What it does |
| --- | --- |
| `cargo test --workspace` | The unit tests of both crates |
| `cargo fmt --all -- --check` and `cargo clippy --workspace --all-targets -- -D warnings` | Form and lints |
| `node ci/promises.mjs` | Looks in the source for what the program never does |
| `node --test ci/ci.test.mjs` | The tests of the release: the key, the signature, when a release is made |
| `node e2e/run.mjs` | Builds the site and the program for the tests and runs every end-to-end test (`node e2e/run.mjs keys` only those with "keys" in the file name) |
| `node e2e/installer.mjs` | On Windows: installs an older version and lets it update itself with real installers |
| `npm run build` | On Windows: the installer, in `target/release/bundle/nsis/` |

The end-to-end tests need `tauri-driver` (`cargo install tauri-driver --locked`), and on Linux a display and `WebKitWebDriver` (`xvfb-run -a node e2e/run.mjs`, with `openbox` and `xdotool` for the tests that close a window and press keys). They start the program built with the cargo feature `e2e`, which takes the site's address and the game's folders from the environment and so can be pointed at a site and a pretend game on the same computer. A release is never built with that feature, and the workflow checks the built program for it. The program for the tests is also built without the update key and never asks GitHub for a newer version: a test tells it of one, or gives it an address on the same computer to ask. So no test installs a real release on the computer it runs on.

The site in the tests is this checkout's own, so a change to `src/` is tested in the program before it is published. That matters because the program shows the published site: a change that breaks the bridge reaches every installed program with the site's next deploy.

## Releases

The workflow `.github/workflows/desktop.yml` ("Windows app") runs on every push that changes the program or the site. It always runs the checks and the end-to-end tests on Linux. When the program itself changed it also runs on Windows: the unit tests, the end-to-end tests, the update with real installers, and the build of the installer, which can be downloaded from the run's page under "Artifacts" to try it.

**A release is made from `main` alone, and only of a version that has no release yet.** The version is the one in `Cargo.toml` here. So releasing a new version is: raise `version` in `desktop/Cargo.toml` (and run `cargo check` so `Cargo.lock` follows), and merge that to `main`. The run on `main` then tests, builds, signs and publishes `desktop-v<version>` with two files: `TarkovFieldbook-setup.exe`, and `latest.json`, which installed programs read to learn that a newer version is out. Nothing is published when a test fails, and merging any other change publishes nothing.

A release is needed only when the program's own code changed. The site inside is always the newest without one.

### The update key, made once

Updates are signed, so an installed program installs only what was built here. The key is made once, by a workflow, after two things are done by hand in the repository's settings. It takes a couple of minutes.

1. **Make the place the password is kept in.** Open [Settings › Environments › New environment](https://github.com/Nahoy93/TarkovFieldbook/settings/environments/new), name it `release` and choose "Configure environment". Under "Deployment branches and tags" choose "Selected branches and tags" and add the rule `main`. From now on only a run on `main` can read what the environment holds.
2. **Add the password.** On the same page, under "Environment secrets", add a secret named `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Let a password manager make its value: at least 32 random characters with small and capital letters, digits and signs. Keep it in the password manager as well, since GitHub never shows it again.
3. **Run the workflow.** Open [Actions › Windows app: make the update key](https://github.com/Nahoy93/TarkovFieldbook/actions/workflows/desktop-key.yml), choose "Run workflow" on `main`.

The workflow makes the key, commits its two halves to `main`, and starts the workflow "Windows app", which releases the first version that updates itself. The public half is in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`) and so in every program built from then on; it can only check a signature. The private half, which signs, is `src-tauri/update.key`, locked with the password. It lies in a public repository, so it is exactly as safe as the password is long and random, and the workflow refuses a short or simple one. Only the last job of a release reads the password, to sign the installer, and it checks the signature a second time with Node's own cryptography (`ci/minisign.mjs`) before anything is published.

The simpler way, without step 1, is a repository secret of the same name (Settings › Secrets and variables › Actions). It works the same, but then a workflow on any branch could read the password.

The workflow refuses to make a second key. Installed programs trust the first key alone: **if the password is lost, or the key is replaced, no installed program can update itself again**, and everyone has to install the next version by hand. Keep the password.

### Without the key

Until the key is made, nothing is released by itself. To publish the program anyway, run the workflow "Windows app" by hand on `main` with "Make a release that does not update itself" ticked. That release has the installer alone; whoever installs it gets later versions by downloading them.

### Trying a build before it is released

Every run that builds on Windows keeps the installer for 30 days: open the run under [Actions › Windows app](https://github.com/Nahoy93/TarkovFieldbook/actions/workflows/desktop.yml) and download `TarkovFieldbook-setup.exe` under "Artifacts". A build from a branch does not update itself, so it stays the version you are trying. The program shows the published site, so a build can do what the site on `main` can do: a change to `src/` shows in it only once it is merged and deployed.
