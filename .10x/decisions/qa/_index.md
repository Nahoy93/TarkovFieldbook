# QA decisions

| Slug | Description | Status |
| --- | --- | --- |
| windows-app | How the Windows app is tested: the site's tests, Rust unit tests, the promises, the tests in the built program on Linux and Windows, and a real update between two installers | Every automated test passes on both systems (`.10x/reviews/2026-12-22-qa-report.md`, 22 Dec 2026). The owner's first run with the real game is asked for |

Cross-cutting: a test is never skipped or weakened to get a green run. Tests stay on the computer they run on. After a failure only what failed is run again. A failing run on GitHub is read from its annotations, since its log cannot be read from where the work is done.
