# Security review: the Windows app

**Date:** 17 Dec 2026
**Scope:** `desktop/` (the program), `src/desktop/` and the shared log reading in the site, `src/sync/spot.ts`, `.github/workflows/desktop.yml` and `desktop-key.yml`, `desktop/ci/`.
**Method:** reading the code and configuration against the threats below; the checks named are automated and run on every change.
**Verdict:** fit to hand to the owner for a first run. Two settings are the owner's and are asked for: limit the GitHub environment `release` to `main`, and keep the update key's password. No finding blocks.

## 1. The game account: staying clear of the anti-cheat

The program must give the anti-cheat nothing to object to. What that means was taken from BattlEye's own FAQ, public analyses of what it looks at, and how the long-standing log reader TarkovMonitor works (facts only; its code is GPL and was not used).

| It never | How that is held |
| --- | --- |
| opens, lists or reads another program's process, memory or modules | No such call exists in `desktop/core` or `desktop/src-tauri`. `ci/promises.mjs` searches both crates for 14 such Windows calls and fails the run on one; it also refuses crates made for it (`sysinfo`, `process-memory` and others) |
| asks whether the game runs | "The game seems on" is judged by the site from the log's last write and its own raid status (`src/desktop/update.ts`) |
| sends keys or clicks, or hooks the keyboard | Keys are registered with `RegisterHotKey` through Tauri's plugin. The one direct Windows call is `GetAsyncKeyState` for the single key the player chose, while it is held (`keys.rs`, the only `unsafe`). `SendInput`, `keybd_event`, `SetWindowsHookEx` and raw input are searched for |
| takes a picture of the screen or draws over the game | No capture call, no always-on-top, no transparent or click-through window; all searched for |
| writes in the game's folders | Logs are opened read-only with full sharing and closed after each read (`core/src/read.rs`). Of screenshots only names are listed |
| runs from a temporary folder | Installed per user under `%LOCALAPPDATA%` (the installer test checks it). Exception, told to the owner: during an update the installer itself runs from a temporary folder for a moment, and only starts by itself when the game is silent |

**The one change to the player's files** is W6: old screenshots with a position in their name go to the recycle bin. It is off until the player chooses a number of days and says yes to the first batch; the shell, not the site, picks the files; the folder is the player's Documents, not the game's install folder.

**What the installer does:** Tauri's NSIS installer asks Windows' Restart Manager which programs hold the app's *own* file, to close a running copy of the app before replacing it. It names only that file. It does not list processes in general.

**Residual risk:** BSG's licence gives BSG the last word on any outside tool, whatever the tool does. The owner was told on the proposal page before choosing.

## 2. Web content reaching the computer

The window shows a web site, and the bridge lets that site read files. The site is ours, but it is still web content.

- **Who may call:** only `https://nahoy93.github.io/TarkovFieldbook/*`, by its whole address (`capabilities/site.json`, `local: false`). GitHub Pages serves all of an account's projects under one origin, so the origin is not enough: calls travel as messages, which carry the page's address, because the site's content policy blocks Tauri's own request address on purpose (ADR-002, `scripts/policy.test.ts`). An end-to-end test loads a page of the same host outside the path and gets nothing.
- **What may be called:** ten `bridge_` commands and nothing of Tauri's or its plugins' (`build.rs` declares them; a release is built without `dynamic-acl`, so nothing can be added at run time). An end-to-end test tries eleven other commands from the site's page and all are refused.
- **Where the window may go:** the start page and the site. Other http(s) addresses go to the player's browser; `file:`, `javascript:`, `data:` and app schemes go nowhere; new windows are refused (`site.rs`, with tests for look-alike hosts, ports, user info and path tricks).
- **No paths from the page:** a log is named by session and file, each matched against the game's own pattern before a path is built (`core/src/names.rs`; tests try `..`, absolute paths, other extensions). At most 1 MiB is read at a time. Folders come from the registry and known places, or from Windows' own folder picker in the player's hand.
- **Notifications:** plain text, control characters removed, clipped, at most twelve a minute.
- **If the site were compromised** (someone who can push to `main` or to GitHub Pages): they could read the text of the game's logs and the names of screenshots, show notifications, recycle old position screenshots and ask for an update check. They could not read other files, run anything, or install anything not signed with the update key. The site's own data (progress, sync keys) would be theirs, as in a browser.

## 3. The update (W12)

A program that installs what it downloads is the most dangerous part. See ADR-003.

- **What is installed:** only an installer whose minisign signature fits the public key built into the program, *and* names the version the answer claims (`requireSignedVersion`). The address is fixed at build time to this repository's latest release, https only in a release build. No downgrade. `ci/promises.mjs` fails the run if any of that is loosened.
- **Tested for real** on Windows on every change (`e2e/installer.mjs`): an installer with one byte changed is refused; a release claiming version 99.0.0 with the genuine signature is refused; the genuine one installs. The key is made for that run.
- **The key:** the private half is in the repository, locked by Tauri's tool (scrypt) with a password that exists only as a GitHub secret. `ci/key.mjs` refuses a password under 32 characters or with little variety. **Finding (accepted):** the key's safety is that password, for as long as the key is used. A reused or guessable password would let anyone sign. The owner is told to generate it in a password manager.
- **Who can read the password:** the job `publish` and the key workflow, through the environment `release`. **Action for the owner:** limit that environment to the branch `main`; until then a workflow on any branch could name the environment. The build job never has the password, so code that runs during a build (dependencies' build scripts) cannot take it.
- **Who can release:** whoever can push to `main`. `main` is not protected. That is outside this change and the owner's setting; with it unprotected, the key adds nothing against someone with push rights, and everything against someone without.
- **A branch build** has no public key: it asks nobody and installs nothing, so a trial installer cannot be turned into something else later.

## 4. The player's own devices (W8)

The position record's address, access token and encryption key are each a SHA-256 hash, under a label of its own, of the key of the player's own sync record: a random 256-bit key that only their devices hold, so no part gives another and none can be guessed. The server stores ciphertext under an address it cannot link to a player's name, exactly as for the existing records; friends are never given this record. No new server code.

## 5. The workflows

- Only GitHub's own actions. `permissions: contents: read` by default; `contents: write` only in `publish` and in the key workflow (which also needs `actions: write` to start the first release).
- No script interpolates untrusted text into a shell: inputs reach scripts through the environment, programs are started without a shell (`ci/step.mjs`, `e2e/run.mjs`), and PowerShell scripts in the tests travel encoded.
- `publish` creates the release as a draft, checks that the tag in the built artifact is the tag being released, and only then makes it public.
- Third-party code that runs in a job: the npm and cargo dependencies, pinned by lock files; `tauri-driver` at a named version; Microsoft's Edge driver, fetched over https from Microsoft when the image's version does not fit. None of these run in the job that has the password, except the npm packages of `desktop/` (Tauri's command line tool, which signs).

## 6. Privacy

The program sends nothing of its own anywhere except the update question to GitHub (a plain request for a file, which tells GitHub the computer's address as any download does). Everything else is the site's traffic, as in a browser: GitHub Pages, the wiki's picture host, and the sync server only when the player shares or syncs, end-to-end encrypted. No telemetry, no crash reports.

## Findings

| # | Finding | Severity | State |
| --- | --- | --- | --- |
| 1 | The locked private key is public; its safety is the password | Medium | Accepted (ADR-003). Password rules enforced; the owner told how to make and keep it |
| 2 | The environment `release` is not limited to `main` until the owner does it | Medium | Asked of the owner in the handover; the steps are in `desktop/README.md` |
| 3 | `main` is not protected | Medium, outside this change | Told to the owner |
| 4 | The installer is not code-signed | Low | The owner did not choose W14; Windows warns once |
| 5 | The newer program in the installer test loads the published site from the runner | Informational | It is the release configuration under test; noted in the file |
| 6 | Not verifiable here: behaviour next to the real game and BattlEye | Open until the owner's first run | The rules above are what can be shown without the game |
