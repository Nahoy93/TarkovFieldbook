# Security decisions

| Slug | Description | Status |
| --- | --- | --- |
| windows-app | What the Windows app protects (the game account, the computer, the progress, the update key), the lines it holds and where each is checked | Reviewed on 17 Dec 2026 (`.10x/reviews/2026-12-17-security-review.md`); two things are the owner's to do: limit the environment `release` to `main`, and keep the key's password |

Cross-cutting: the program never touches another program's process, input, screen or window, and reads the game's files without changing them; `desktop/ci/promises.mjs` looks for a broken promise on every run. Secrets are never asked for or handled in a conversation: the owner types them into GitHub's settings.
