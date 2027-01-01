# Architecture decisions

| Slug | Description | Status |
| --- | --- | --- |
| windows-app | A Tauri shell that shows the site and gives it ten commands; all game logic stays in the site. The site asks by message through one handle; the program updates itself by a signature | ADR-001, ADR-002 and ADR-003, accepted; built, in a pull request |
| patch-1-4-update | A location the wiki has no interactive map of can get a map made by hand from a picture of its wiki page, with the quests' places set by hand and tied to that upload of the picture (`scripts/data/hand-maps.json`); the wiki's own map wins by itself when it comes | ADR-004, accepted (the owner's choice on a card, 1 Jan 2027) |

Cross-cutting: the site must keep working in a plain browser and with an older shell. Whatever the shell offers is asked for through `src/desktop/`, never assumed. The site's content policy is part of the bridge: it must never name `ipc:` or `http://ipc.localhost` (`scripts/policy.test.ts`).
