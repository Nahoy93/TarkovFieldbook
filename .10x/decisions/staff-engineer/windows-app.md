# Windows app: patterns and standards

- **The site's code stays one code base.** No build flag for the Windows app: the same bundle asks at run time whether a shell is there (`inShell()` in `src/desktop/bridge.ts`). What is only for the Windows app shows only there.
- **One seam.** `src/app/logsFolder.ts` is where a folder comes from. The native folder is given there; `logs.ts`, `shots.ts` and `live.ts` do not learn about the shell beyond "look now" events.
- **The site imports nothing of Tauri** (ADR-002): `window.__tfbShell.invoke` and the `tfb-shell` event are the whole contract. What the shell answers is cleaned before use (`updateReport`), since an installed shell may be older or newer than the site.
- **Texts** go in both `src/i18n/sv.ts` and `en.ts`, in the same order, as always.
- **Rust:** edition 2021, the version pinned in `desktop/rust-toolchain.toml`, `cargo fmt`, `cargo clippy --all-targets -D warnings` on Linux and Windows, no panics on bad input from the site (every command returns a result with a short word for why not). One `unsafe` call in all of it: `GetAsyncKeyState`, to see when the held Morse key is let go (`keys.rs`). Windows-only code behind `#[cfg(windows)]`, with the same behaviour pretended on Linux for tests where it matters.
- **Names from the site are data:** every session and file name is matched against a fixed pattern in `desktop/core` before it meets the file system; tests try to climb out.
- **No process APIs.** Nothing in the shell may enumerate or open processes, send input, capture the screen or sit on top of another window. `desktop/ci/promises.mjs` looks for the calls and crates that would, and for a loosened capability or update configuration, on every run.
- **Test-only behaviour lives behind the cargo feature `e2e`** (the site's address and the folders from the environment, a pretended update). A release is never built with it; the workflow looks for its marks in the built program.
- **CI:** `ci.yml` stays as it is for the site. `desktop.yml` runs when the program or the site changes; its scripts are in `desktop/ci/` and say what failed as annotations on the run.
- **Comments and docs** in the repository's plain English, as elsewhere.
