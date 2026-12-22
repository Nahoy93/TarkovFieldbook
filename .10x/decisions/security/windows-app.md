# Windows app: security

The full review is `.10x/reviews/2026-12-17-security-review.md`. What it settled:

## What is worth protecting

1. **The player's game account.** Anything the anti-cheat could read as interference: a handle on the game's process, a hook, input sent to the game, a picture of its screen, a window over it.
2. **The player's computer.** The program reads files, can move some to the recycle bin and can install a new version of itself.
3. **The player's progress and sync keys**, kept by the site in the web view's own profile.
4. **The update key**, which decides what every installed program will install.

## The lines that are held, and where

| Line | Held by |
| --- | --- |
| The program never touches the game or any other program | No such call in the code; `ci/promises.mjs` looks for the calls and crates that would on every run; the rules are in `desktop/README.md` |
| Only the published site reaches the bridge | `capabilities/site.json` (the whole address, `local: false`), calls by message (ADR-002), Tauri built without `dynamic-acl`; a unit test and an end-to-end test with a page of the same host outside the path |
| The window shows only the start page and the site | `site.rs` (`judge`): other web addresses go to the browser, every other scheme nowhere; new windows are refused |
| No command takes a path | Sessions and files are names checked against the game's own patterns (`core/src/names.rs`); folders come from the system or the system's folder picker |
| Reading never changes the game's files | Opened for reading with full sharing, closed after each read; nothing is written in either folder |
| The one change to a player's file is the recycle bin | Off until turned on; the shell picks the files itself (position in the name, old by name and by file time, only in the Screenshots folder); `trash` pinned to one version; never a delete |
| An update is installed only by its signature, for the version it claims | Tauri's updater with `requireSignedVersion`; the address fixed at build time; no downgrade; `ci/promises.mjs` reads the configuration |
| The key's password is read by one job | The environment `release`, to be limited to `main` by the owner; the build never has it; the signature is checked a second way before a release is published |
| A release is never a test build | The feature `e2e` leaves marks that `ci/promises.mjs --release` looks for in the built program |

## Accepted, with the owner told

- The installer is not code-signed (W14 was not chosen): Windows warns at the first install.
- The locked private key lies in a public repository: its safety is the password's length and randomness (ADR-003). The workflow refuses a weak password; it cannot know a reused one.
- `main` is not protected: whoever can push there can release. That is the owner's setting to change.
- BSG's licence leaves BSG the last word on any tool; the program is built to give no cause.

## For later changes

- A new bridge command gets a permission of its own in `build.rs` and `capabilities/site.json`, takes no path, and answers a short word when it refuses.
- The site's content policy must never name `ipc:` or `http://ipc.localhost` (`scripts/policy.test.ts`).
- A new dependency of the shell is read for what it does on Windows before it is taken, and added to `NEVER_CRATES` thinking: nothing that lists processes, sends input or takes pictures.
- The update's address, the key and `requireSignedVersion` are not changed without a new ADR.
