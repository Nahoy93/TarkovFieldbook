# Windows app: scope

**Who:** the owner and the friends they play with, on Windows 10 or 11, with the game from BSG's launcher or Steam.

**The base** (asked for; built without further questions): see "What is built without asking" in `.10x/specs/2026-12-17-windows-app-design.md`.

**Success:** after installing and one click on "Följ spelet", a quest the game logs is marked, a screenshot taken in a raid puts the player on the map and in the friends' shares, and a friend's chat message is heard, all with the app behind the game and with no permission question after a restart.

**Improvements** (the owner ticked them on the page "TarkovFieldbook som Windows-app", artifact `3724dec2-bbc2-4b93-ac1c-ac7630aa25f1`, collection `picks`, on 17 Dec 2026: **W1, W2, W3, W6, W7, W8 and W12**. Those are built, as the page worded them; the others are not, and nothing new is added without asking):

| Id | What | Recommended |
| --- | --- | --- |
| W1 | The map and the game mode follow the log when a raid loads (the old F2) | Yes |
| W2 | Raid status and time in the app; the position goes when the raid ends | Yes |
| W3 | Windows notifications for game events (match found, raid starts, quest, flea sale, insurance) | Yes |
| W4 | A sound when a position was read | |
| W5 | Show the game's screenshot key | |
| W6 | Move old position screenshots to the recycle bin (off until turned on) | |
| W7 | A Morse key of the player's own that works in the game, held for dot and dash | Yes |
| W8 | The player's position on their own devices | Yes |
| W9 | Which friends are in the player's group | |
| W10 | Links open in the app (`tarkovfieldbook://`) | |
| W11 | Start with Windows, an icon by the clock, close to it | Yes |
| W12 | The program updates itself (needs a one-time setting by the owner) | Yes |
| W13 | Backups to a folder by themselves | |
| W14 | No Windows warning at install (code signing) | |
| W15 | A key that brings the app forward | |

**Told no, with the reason, on the same page:** a window on top of the game, screenshots taken by the app, reading the game's memory or network.

**How the chosen ones were settled where the page left room** (each can be changed in a word): W1 is on from the start, and the map page changes map only when it is open on another one; all five of W3's notifications are on, and show when the app is not in front; W6 stays off until a number of days is chosen, and asks before the first files go; W8 is on when sync is on, with a switch; W12 installs by itself only at a start with the game silent for ten minutes, at most twice per version, with a switch, and otherwise offers the version in a banner.
