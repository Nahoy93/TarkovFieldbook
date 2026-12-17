# Windows app: patterns and standards

- **The site's code stays one code base.** No build flag for the Windows app: the same bundle asks at run time whether a shell is there (`src/desktop/bridge.ts`). Code that is only for the shell is imported lazily, so a browser does not download it.
- **One seam.** `src/app/logsFolder.ts` is where a folder comes from. The native folder is given there; `logs.ts`, `shots.ts` and `live.ts` do not learn about the shell beyond "look now" events.
- **Texts** go in both `src/i18n/sv.ts` and `en.ts`, as always.
- **Rust:** edition 2021, `cargo fmt`, `cargo clippy -D warnings`, no `unsafe` of our own, no panics on bad input from the site (every command returns a result). Windows-only code behind `#[cfg(windows)]`, with the same behaviour faked on Linux for tests where it matters.
- **Names from the site are data:** every session and file name is matched against a fixed pattern in `desktop/core` before it meets the file system; tests try to climb out.
- **No process APIs.** Nothing in the shell may enumerate or open processes; a note in `desktop/README.md` says why, and a test greps the sources for the usual calls.
- **CI:** `ci.yml` stays as it is for the site. `desktop.yml` runs when the shell or the site's desktop code changes.
- **Comments and docs** in the repository's plain English, as elsewhere.
