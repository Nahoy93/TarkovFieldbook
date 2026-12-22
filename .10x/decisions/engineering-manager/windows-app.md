# Windows app: plan

In this order; each step was checked before the next.

| | Step | Status |
| --- | --- | --- |
| 1 | `desktop/core`: folders, listing, reading, watching, with tests | Done |
| 2 | `desktop/src-tauri` and `desktop/start`: window, navigation lock, capabilities, the bridge; runs on Linux against a local copy of the site | Done |
| 3 | `src/desktop` and the seam in `logsFolder.ts`: the native folder, events, keys, notifications; the settings and chat texts; Vitest | Done |
| 4 | `desktop/e2e`: the built shell with a pretend game, on Linux | Done |
| 5 | The improvements the owner ticked: W1, W2, W3 (the raid), W6 (old screenshots), W8 (own devices), W7 (own Morse key), W12 (updates), each on top of the last, each with unit and end-to-end tests | Done |
| 6 | `desktop.yml` and `desktop-key.yml`: checks and tests on Linux and Windows, a real update with installers, the installer as an artifact, the release | Done; the first runs on Windows are being read |
| 7 | Documents: `desktop/README.md`, the README, the spec, ADR-002 and ADR-003, the state files; the pull request | In progress |
| 8 | The owner: try the installer with the real game; make the update key (`desktop/README.md`); merge | Waits for the owner |

Risks, as they turned out: the Windows build can only be tried in CI and its log cannot be read from the sandbox, so every script says what failed as an annotation on the run; the game cannot be run at all, which the owner's first run closes.
