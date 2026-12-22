# Windows app: build, tests and release in GitHub

How to do each thing is in `desktop/README.md` ("Working on it", "Releases"). This is why it is set up the way it is.

## The two workflows

**`desktop.yml` ("Windows app")** runs on a push that changes the program, the site, the sync server or the workflow itself, and by hand. The site's own `ci.yml` and the deploys are untouched.

| Job | Where | What |
| --- | --- | --- |
| `scope` | Linux | Decides what the run is to do (`ci/scope.mjs`): whether Windows is needed at all (not when only the site changed on a branch), and whether a release is to be made. Its decision is a notice on the run. |
| `linux` | Ubuntu 24.04 | Rust's form, Clippy twice (the program, and the tests' build), the unit tests, the tests of what makes a release (`ci/ci.test.mjs`), the promises (`ci/promises.mjs`), then every end-to-end test in the real program on a virtual display. |
| `windows` | Windows Server | Clippy twice and the unit tests natively, every end-to-end test in the real program on WebView2, then a real update with installers (`e2e/installer.mjs`). |
| `build` | Windows Server | The release build and its NSIS installer, with no secret at hand; checks that it is not a test build; the installer as an artifact of the run. |
| `publish` | Linux, environment `release` | Only when a release is due. Signs the installer, checks the signature a second way, publishes the release as a draft and then for real. |

**`desktop-key.yml` ("Windows app: make the update key")** is run once, by hand, on `main`: it makes the key, commits its two halves and starts the first release (ADR-003).

## Choices

- **A release is made from `main` only**, of a version (`desktop/Cargo.toml`) that has no tag `desktop-v<version>` yet, and by itself only once the key is set up. Before that, a run by hand with "a release that does not update itself" makes one. Merging publishes nothing by itself.
- **A branch's build never updates itself:** it is built with an empty public key, so a trial installer cannot be replaced by a release behind the player's back, and no branch can make a program that trusts the key.
- **The built program is asked whether it holds the key** (`holdsKey` in `ci/release.mjs`), not only the configuration it was built from: a release that did not hold it could never update itself, and a trial build that held it would install the next release over itself. Either stops the build job.
- **The password lives in the environment `release`**, which the owner limits to `main`. Only `publish` and the key workflow name that environment. `publish` builds nothing: it downloads the installer the `build` job made, signs and uploads.
- **Rust is pinned** (`rust-toolchain.toml`, installed by `ci/rust.mjs`): GitHub's images move to a new Rust every few weeks, and a new Clippy would fail a run that changed nothing. Raising the pin is a one-line change with its own run.
- **Actions are GitHub's own only**, at a major version (`checkout`, `setup-node`, `cache`, `upload-artifact`, `download-artifact`). No third-party action runs in any job, least of all in the one with the password. Tauri's command line tool comes from `desktop/package-lock.json`; `tauri-driver` is installed with `--locked` at a named version.
- **Every command is wrapped** (`ci/step.mjs`) so that a failure is told as an annotation on the run, with the command's last lines, and the tests tell each failing test the same way (`e2e/annotate.mjs`). The sandbox this was built in cannot read a run's log, and the owner reads on a phone: both see the reason on the run's page. The long test steps have a time limit that names the test a run hangs in.
- **Caches:** the cargo registry and `target` per toolchain and lock file, saved before the tests run so a failing test does not cost the next run its build; `tauri-driver` by version. The release build caches only the registry: its `target` would be large and rarely reused.
- **The Edge driver** must match the WebView2 runtime on the runner. `ci/edgedriver.mjs` reads both versions and fetches Microsoft's driver for the runtime only when the image's own does not fit.
- **Pictures** the tests take are an artifact of each run (`pictures-linux`, `pictures-windows`), kept 14 days.

## What a run costs

The repository is public, so the minutes are free. A run takes about a quarter of an hour (the run of 17 Dec 2026: the Linux job 16 minutes, the Windows job 11 and the installer 7, side by side). The end-to-end tests are the long part: the program is started 23 times. On GitHub's Linux runner each start takes 30 seconds, against 1 second on Windows and where this was built, and that is most of the Linux job. The cause is not found; it costs time, not correctness. The Windows jobs are skipped for a branch push that only changes the site.

To turn the whole thing off: disable the workflow "Windows app" under Actions, or delete `desktop.yml`. Nothing else depends on it.

## The first release run (22 Dec 2026)

The owner made the key with `desktop-key.yml` (run `51170934273`: the key, the commit `9aa0260` on `main`, and the start of `desktop.yml`). That run of `desktop.yml` (`51170992246`) built the installer with the key ("It updates itself") and failed in the tests on both systems, so `publish` did not start and nothing was released: the gate held. The cause was in the tests, not in the program or the key (the QA report, finding 8). A run in the state "the repository has its key" had never happened before that day; the tests are now independent of that state.

The fix was merged the same evening (#26), and its run on `main` (`51190701208`) released `desktop-v0.1.0` 17 minutes after the merge: every job green, the built program held the key, `publish` signed the installer, checked the signature and published the release with `TarkovFieldbook-setup.exe` and `latest.json`. It was the first run of `publish`, and it needed no change. What was published was then fetched and checked from outside (the QA report, finding 10).

## Rollback

- **A bad release:** delete it on GitHub (the release and its tag). Programs that have not updated yet never see it. Those that have must get a fixed version, which is a new release with a higher version number; if the bad one cannot start at all, by hand.
- **A bad merge that released nothing:** revert it; the site's deploy is separate and unaffected.
- **The key leaked or its password is lost:** see ADR-003. There is no way back for installed programs; the next version is installed by hand, with a new key.
