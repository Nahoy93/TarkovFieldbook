# Windows app: how it is tested

The results are in `.10x/reviews/2026-12-22-qa-report.md`. What was decided:

## The layers

| Layer | What it is for | Where |
| --- | --- | --- |
| The site's tests (Vitest) | All game logic: the log parser, the raid's state, quests, sharing, the position, and the desktop code with the shell in memory (`src/desktop/*.test.ts`) | `npm test` in the root; the workflow `CI` |
| Rust unit tests | Finding the folders, the names that may meet the file system, reading a log without locking it, the bridge's refusals | `cargo test --workspace` in `desktop/`, on Linux and Windows |
| The promises | That the program still does none of what it never does: the Windows calls and crates that would touch another program, the capabilities, the update configuration, and that a release is not a test build | `node ci/promises.mjs`, on every run |
| The tests of what makes a release | The key, the signature, `latest.json`, when a release is made | `node --test ci/ci.test.mjs` |
| The tests in the built program | Everything a player sees, in the real window with the real bridge, against a pretend game | `node e2e/run.mjs`, on Linux and Windows |
| A real update | That an installed program installs a signed newer one and refuses a forged one | `node e2e/installer.mjs`, on Windows |

## Decisions

- **The game is never needed.** A pretend game (`desktop/e2e/game.mjs`) writes the folders, log lines and screenshot names of the real one. What only the real game shows is the owner's first run.
- **The tests stay on the computer.** The site, the sync server and the update server are served on the loopback. The one exception is the newer program in the installer test, built as a release is: it loads the published site for a moment.
- **The tests' flavour is a cargo feature** (`e2e`): it takes the site's address and the folders from the environment and records notifications instead of showing them. A release is never built with it, and the built program is searched for its marks.
- **The site under test is this checkout's**, so a change to `src/` is tested in the program before it is published. The program shows the published site, so that is the moment a mistake can still be caught.
- **On Windows the tests name the web view's profile folder**, close the window as a player does and wait for the web view's processes to end. Without that the Edge driver gives every start an empty profile, and nothing that should survive a restart does.
- **Every wait has a limit and says what it waited for**, and each test writes its name as it begins. A run's log cannot be read from where this was built; failures are read as annotations on the run.
- **A test does not assume that the window has the keyboard.** It looks.
- **A test does not assume the computer's language.** The app speaks Swedish on a Swedish computer; where a test reads the app's words it accepts both languages. The tests were run in both.
- **No test depends on whether the repository has its update key.** The tests of the key make keys of their own in a copy of the configuration with the key taken out; the program for the end-to-end tests is built without the key (and the build is checked for it); the installers of the update test get a key made for that run. The first release run failed because this was not so (the QA report, finding 8).
- **A build for the tests never asks GitHub for a newer version.** A test tells it of one (`TFB_UPDATE`) or gives it an address on the same computer to ask (`TFB_UPDATE_URL`); with neither it asks nobody, whatever key it was built with. So no test can install a real release on the computer it runs on.
- **After a failure only what failed is run again** (`node e2e/run.mjs --keep update` runs the files with "update" in the name, with the last builds).

## Not covered, and why

The real game's log lines, the anti-cheat, Windows' own notifications, the Morse keys in front of the real game, the save dialog of a backup, two computers over the real sync server, and an installed release that updates itself to the next one from GitHub (the key was made and version 0.1.0 released on 22 Dec 2026; what was published was checked from outside, the QA report, finding 10). Each is on the owner's list in `.10x/handoff.md`.

## Debts

- Starting the program takes 30 seconds on GitHub's Linux runner and 1 second elsewhere; the cause is not found.
- **The sharing suite failed once on GitHub's Linux runner, and the cause is not found** (1 Jan 2027, run 53097259397, on a commit of the patch 1.4 update). Anna's app did not say within 15 seconds that Erik was added (`sharing.test.mjs`, "a player makes a link for a friend…"); the five failures after it are the same one, since her question stayed open over the rest. The run before it, fifty minutes earlier on the same runner image and the same web view, was green, and nothing between the two commits touches the program, the sync server, the sharing code or the test. The step is one press and one read from the server, and takes 3 milliseconds here; here it passed 19 times of 19 on that code, 14 of them paced as on GitHub. Measured and ruled out: the server closing an idle connection under the read (at that pace the app's connection has been idle about 8 seconds, and the server closes at 5), a part of the app loading at that moment (the page loads nothing then but the read), and the web view's processes ending while the page idles (none ends, and a read after 70 idle seconds still takes 3 milliseconds). The log said only "Last: false". Since then the wait says what the question shows, whether it is shown, whether the app holds the friend all the same, how the page is and what the server was asked last (`added` in the test): the next failure is read from its annotation.
- **In the sandbox this was built in, the web view's page crashes since 1 Jan 2027 with the display's default renderer** (Mesa's llvmpipe: "invalid opcode" in the kernel log, and the driver says "session deleted because of page crash"). `GALLIUM_DRIVER=softpipe` runs the tests there (with `Xvfb :99` and `openbox`, as the workflow starts them); a picture then takes ten seconds and more, so the suites with pictures are slow. GitHub's runners are not affected.
- Three installer tests each wait 52 seconds for a folder that the ended program's web view still holds (the QA report, finding 11).
- The suites that close a window and press keys can skip themselves where the display cannot do it. They do not skip on GitHub, but nothing fails the run if they one day did.
