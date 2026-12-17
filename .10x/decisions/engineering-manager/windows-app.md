# Windows app: plan

In this order; each step is checked before the next.

1. `desktop/core`: folders, listing, reading, watching, with tests.
2. `desktop/src-tauri` and `desktop/start`: window, navigation lock, capability, the eight commands; runs on Linux against a local copy of the site.
3. `src/desktop` and the seam in `logsFolder.ts`: the native folder, events, keys, notifications; the settings and chat texts; Vitest.
4. `desktop/e2e`: the built shell against made-up game folders, on Linux.
5. `desktop.yml`: the same on `windows-latest`, the installer, pictures to a draft release.
6. Documents: `desktop/README.md`, the README, the state files; the pull request.
7. The improvements the owner ticked, each as its own step on top.

Risks: the Windows build can only be tried in CI (slow turns), and the game cannot be run at all; the owner's first run closes that.
