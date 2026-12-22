# DevOps decisions

| Slug | Description | Status |
| --- | --- | --- |
| windows-app | `desktop.yml` (checks and tests on Linux and Windows, the installer, the release) and `desktop-key.yml` (the update key, made once) | Built; runs on every change to the program or the site. A release waits for the owner's one-time setup |

Cross-cutting: only GitHub's own actions, at a major version. A workflow says what failed as an annotation on the run (`desktop/ci/step.mjs`), because a log cannot be read from every place this is worked on. The site's `ci.yml` and deploys are separate and unchanged.
