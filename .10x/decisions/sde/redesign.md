# Redesign: the whole app in the design of the clickable prototype

Asked 12 Dec 2026: "Kan du göra ett förslag på att designa om hela projektet? Du får göra hur du vill och det ska vara ännu mer användarvänligt och kompromissa inte", then "väldigt modernt funktionsmässigt", a way to get the player's progress from the game, and the hidden caches on every map that has them. The owner approved a clickable prototype on real data ("Det ser jättebra ut nu") and asked to build it in ("Ja bygg in det").

## What was built

- **Shell** (`src/App.tsx`): a side menu (a bottom bar on phones), a top bar with the page's title, search and the profile (faction, level, mode), toasts with undo, keyboard shortcuts (`?` lists them), and the wiki credit in the footer. Hash routes stay: `#/`, `#/quests/<id>`, `#/map/<id>`, `#/hideout`, `#/items/<id>`, `#/story`; the old `#/settings` opens the overview with the settings panel.
- **Pages** (`src/pages/`): Overview (the best map for the next raid, maps by number of quests, progress, quests about to open, loyalty levels, hideout levels to build, events now); Quests (a compact list and the chosen quest's details beside it, objectives to tick off, Gunsmith and Story as before); Map (full screen, panel with Quests, Bring, Items and About tabs, layer presets, raid mode with a wake lock, sharp or fast map picture); Hideout (stations by ready, needs items, locked, maxed); Items (next step or everything left, FIR filter, "keep or sell?"); Story.
- **Overlays** (`src/overlays/`): search everything (Ctrl K or /, with commands such as "level 25"), the settings panel (profile, get from the game, settings), the first visit (mode, faction, level, quests done, or an example profile) and "what's new" for players who had progress before.
- **What the pages share** (`src/app/model.ts`): one model per game mode and profile (task states, active quests per map, needs, station states, keep-or-sell), so the pages stay thin; `src/app/actions.ts` makes every mark with an undo toast.
- **Get from the game** (`src/app/logs.ts`, `src/app/live.ts`): the game's Logs folder, read in the browser in the formats TarkovMonitor reads (application logs name the account and session mode, notification messages of type 10, 11 and 12 are a quest started, failed and finished). Quest ids are the game's, mapped to the wiki's through `src/state/legacy-ids.json`. Chrome and Edge can follow the newest session every four seconds.
- **Saved progress**: the same store and version 2. New settings `quality` (the map picture's width) and `onboarded`; saved settings from before the redesign count as onboarded, so a returning player gets "what's new" and no first-visit questions. New actions `toggleObjective` and `replaceProfile` (log import, example profile, undo).
- **Hidden caches**: the wiki's interactive map marks none on Interchange, though the wiki's cache pages list it. `scripts/data/cache-places.json` has its 88 caches, read from re3mr's map on the wiki (the interactive map's base picture with icons, at half size), and `addCaches` in `build-maps.ts` adds them only to a map that has no cache markers of its own. Reserve is listed with no places: the wiki names caches there but shows none, and the map says so (`MapPlan.cachesUnmarked`).

## Deviations, trade-offs and risks

- The prototype's player search by name was not built: the game's player profiles cannot be read from a web page. The log folder is the way in.
- Code that only some visits need loads on demand: the first-visit dialog, search, the settings panel, Story, the map (Leaflet) and the id table. The main chunk is 499 kB (155 kB gzip), up from 430 kB (135 kB); `vite:preloadError` reloads the page once a minute if a deploy has replaced a chunk an open page asks for.
- The map is fitted beside what stands over it: the panel (400 px on the left, or 46 % of the height on a phone) and on wide screens the tools (64 px on the right). That room is also part of the drag limits, so a wide map such as Interchange is not pulled back under the panel.
- `src/views/` and `src/components/` are gone; their behaviour moved to the pages and the model. `src/App.test.tsx` (23 tests in Swedish and English) covers the pages' behaviour, `src/snapshot.test.tsx` renders every page on the data build.
- The cache places on Interchange are as good as re3mr's flags; the wiki says only some caches spawn in each raid.

## Faction, level and loyalty from the log

Asked 12 Dec 2026: "Kan du läsa in level och faktion också så det uppdateras efterhand från loggen?"

The game writes neither the player's level nor the faction to its logs (TarkovMonitor's README: "PMC level information is not logged by the game"; group notifications name the other players only). So the quests in the log tell what they can (`logHints` in `src/app/logs.ts`):

- **Faction**: the latest quest in the log that only BEAR or only USEC gets (34 such quests on the wiki).
- **Level**: at least the highest level a logged quest needs, or the level its loyalty requirement needs (Textile - Part 1 needs Ragman LL4, which needs level 42). The quest's own level wins a tie, so the reason shown is the simplest.
- **Loyalty levels**: at least the loyalty level a logged quest needs, per trader.
- Values are only raised, never lowered (`raiseProfile` in `src/app/live.ts`): the import shows the hints with the quest behind each before "Uppdatera min profil", and following the game raises them with a toast that says why.
- **Only the newest character counts**: the application log names the profile before each session (`SelectProfile ProfileId:… AccountId:…`), after the session mode. Per game mode the newest profile id wins; events of an older one (an earlier wipe) are left out and counted ("older" in the scan), and events without a profile count from the first time the newest profile was seen.

Risks: a quest's loyalty requirement comes from its tier on the wiki, so a wrong tier there gives a wrong lowest level. A loyalty level the player has lost (reputation below the line) stays raised. If prestige keeps the profile id, quests from before the prestige still count.

The flag that the app follows the game (`useLive`) moved to `src/app/liveFlag.ts`, so the main chunk no longer carries the log reader: 497 kB (155 kB gzip), with the reader in the settings panel's chunk.
