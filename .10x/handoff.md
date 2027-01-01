# Handoff

## Current handoff (SDE → the owner)

**Feature:** the app after game patch 1.4 (`patch-1-4-update`). What was built and how it was checked: `.10x/decisions/sde/patch-1-4-update.md`. The design: `.10x/specs/2027-01-01-patch-1-4-update.md`, ADR-004. How the hand-made data is made and redone: `scripts/guide-places/README.md`.

**State (1 Jan 2027):** the patch's own data has been live since the owner's publish with `allow_drop` on 1 Jan 2027 (507 quests, Season 2, the Christmas event, End of the Line with its extracts, boss and quests). What is written by hand is in one pull request from `claude/project-thread-mbn60r`: the story after the patch, the places of the new guide pictures (seven new pins), and a map made by hand for End of the Line, the owner's choice: the wiki's picture of the game's floor plan as a map that zooms, with nine places for two quests. Built on the real wiki as the deploy builds it, nothing dropped and no new warning showed, and the whole suite passed on that data.

**What only the owner can do**

1. **Merge the pull request.** The site deploys by itself, and the Windows app shows the site, so it needs no new version.
2. **Say yes or no to the drop guard change** (one map may lose up to half its markers without a stop). It is not built.
3. **Write what the game's log calls End of the Line**: the first time the map loads, the Windows app asks which map "…" is. With the name in the app, nobody else is asked.
4. **Still open from before:** try version 0.1.0 of the Windows app with the real game (the list is in the history below, in the Windows app's handoff of 23 Dec 2026).

**For whoever works on it next**

- **When the wiki gets its own interactive map of End of the Line**, the map made by hand steps aside that night and the deploy warns "Maps made by hand no longer used". Then: place the quests on the wiki's map (the guide-places steps) and remove the entry from `scripts/data/hand-maps.json`. The position from screenshots on that map would need the owner's go-ahead first: `scripts/data/map-positions.json` was made from tarkov.dev's extract positions, read once with his yes.
- **When the wiki uploads the floor plan anew**, the deploy warns "Maps made by hand left out" and the app shows the page's first picture without places. The README says how to check the new picture and what to change.
- **Four of the six quests there have no place**, because the floor plan does not show the train station and one guide names rooms the legend does not have. They get places when a map shows those parts.
- **The map made by hand's picture is not kept offline** (the service worker saves the wiki's base pictures by name). Changing that was not asked for.
- **After the next game update**: the nightly deploy brings what the wiki has. By hand: the story (`src/data/story.ts`, with `STORY_CHECKED` and `STORY_PATCH`), a run of the guide-places tools on the new guide pictures with `--update`, and a look at the deploy's warnings (`scripts/data/checks.ts`). If the deploy stops at the drop guard, see what dropped before publishing past it.
- The wiki, its image server and the published site cannot be reached from the sandbox this was built in. What reads them ran as a temporary workflow on the branch, printing to the job's log, and was taken out before the pull request.
- **The Windows app's sharing suite failed once on GitHub** on this branch (1 Jan 2027), in a step the update does not touch, and passes here every time. What was measured and ruled out, and how to read the next failure, is in `.10x/decisions/qa/windows-app.md` under Debts. The same file says how to run the program's tests in this sandbox now (`GALLIUM_DRIVER=softpipe`).
- Nothing new is added without asking the owner first. Not chosen for the Windows app: W4, W5, W9, W10, W11, W13, W14, W15.

## Handoff history

### SDE, QA, Security, DevOps → the owner (the Windows app, 23 Dec 2026)

**Feature:** the Windows app (`windows-app`). What was built: `.10x/decisions/sde/windows-app.md`. How to use, build and release it: `desktop/README.md`. Reviews: `.10x/reviews/2026-12-22-qa-report.md`, `.10x/reviews/2026-12-17-security-review.md`.

**State (23 Dec 2026):** everything the owner chose is on `main` (#25 and #26, merged by the owner), the site is deployed with it, the update key is made (the commit `9aa0260`), and **version 0.1.0 is released**: [desktop-v0.1.0](https://github.com/Nahoy93/TarkovFieldbook/releases/tag/desktop-v0.1.0), signed, with `TarkovFieldbook-setup.exe` and `latest.json`. It updates itself from here on. The first run after the key was made had failed in its tests and released nothing (the tests had only ever run without a key in the repository); #26 fixed the tests, the tests' flavour of the program and the release's own checks, and changed nothing in the program players get (the QA report, findings 8 to 10).

**What only the owner can do, in this order**

1. **Merge the pull request.** Done (#25). The program shows the published site, so the site needed the new code before the program could follow anything. A visitor in a browser sees one new thing: the switch for the own position on other devices (W8).
2. **Try it with the real game** (it could not be run where this was built). Install the trial build: the artifact `TarkovFieldbook-setup.exe` of the newest run of "Windows app" (Windows warns once: "Mer info", "Kör ändå"). A trial build never updates itself. Then, in this order:
   - The first start: the intro, then "Appen hittade spelet. Ska den följa det?" Answer "Följ spelet". Inställningar, Windows-appen shows the two folders it found.
   - Start the game. In the menu nothing shows yet. Start a raid (a practice raid should be enough; it gives no "match found" notification): the chip at the top should say that a map loads, that a match is found, the countdown, and then the raid with a clock; the map page should open the raid's map, and the app should be in the game mode played.
   - In the raid, take a screenshot (the game's own key): the position should show on the map within a second or two.
   - Leave the raid: the chip and the position should go.
   - Finish, start or fail a quest: it should be marked at once, with a Windows notification when the app is behind the game.
   - Share with a friend (or a second device through "Lägg till en enhet"): progress, the position in a raid, and the chat. With the app behind the game, Ctrl+Shift+1, 2 and 3 key a dot, a dash and send.
   - Close the app and start it again: it should follow by itself, with nothing to click.
   - Anything the game logs differently than expected shows as a chip that stays idle or a map that does not open: the log lines of that moment are what is needed to fix it (the session folder's `application` log).
3. **Make the update key, once** (`desktop/README.md`, "The update key, made once"). Done on 22 Dec 2026: the key is in the repository, locked with the owner's password. The password must be kept: without it no update can be signed again.
4. **Merge the fix** (#26), which released `desktop-v0.1.0`. Done on 22 Dec 2026. From here on a release is made by raising `version` in `desktop/Cargo.toml` on `main`.
5. **Install the released version** from the release's page, over a trial build if one is installed (a trial build does not update itself; the release does), and go through the list under 2 with it.

**For whoever works on it next**

- The rules that must hold are in `desktop/README.md` ("What the program does, and what it never does") and are checked by `desktop/ci/promises.mjs`.
- The bridge is only added to; the site's content policy must never name `ipc:` or `http://ipc.localhost` (ADR-002).
- A new version of the program is released by raising `version` in `desktop/Cargo.toml` on `main`. The site inside it needs no release.
- The tests must pass whether the repository has its update key or not, and a build for the tests never asks GitHub for a newer version (`.10x/decisions/qa/windows-app.md`).
- A run's log cannot be read from the sandbox this was built in: failures are annotations on the run (`gh api repos/Nahoy93/TarkovFieldbook/check-runs/<job id>/annotations`).
- Not built, because the owner did not choose them: W4, W5, W9, W10, W11, W13, W14, W15. Nothing new is added without asking.
- Taken out before the pull request, because the owner had not been asked: a section in the settings that told visitors in a browser on Windows that the app exists. Offered at the handover. If it is wanted, it should show only once a release exists, since its link leads to the list of releases.

### Design → SDE (the Windows app)

**Feature:** the Windows app (`windows-app`): see `.10x/specs/2026-12-17-windows-app-design.md`, `.10x/adrs/001-windows-app-shell-shows-the-site.md` and the role files `.10x/decisions/*/windows-app.md`.

**Decided:** Tauri 2 on WebView2, the window shows `https://nahoy93.github.io/TarkovFieldbook/`, eight bridge commands for that address only, all game logic in the site (ADR-001, the owner's choice of 17 Dec 2026).

**To build, in order** (`.10x/decisions/engineering-manager/windows-app.md`): `desktop/core`, `desktop/src-tauri` with `desktop/start`, `src/desktop` and the seam in `src/app/logsFolder.ts`, `desktop/e2e`, `.github/workflows/desktop.yml`, the documents and the pull request.

**Not to build yet:** the improvements W1 to W15, until the owner has ticked them (artifact `3724dec2-bbc2-4b93-ac1c-ac7630aa25f1`, collection `picks`).

**Rules that must hold** (the spec's list): never touch the game's process, read only, no input to the game, no window on top, keys through `RegisterHotKey`, no network code in the shell.

### SDE → QA / review (Morse keys and the add-on)

**Feature:** writing in the chat in Morse code with keys of the player's own, and an add-on for Chrome and Edge for the game (see `.10x/decisions/sde/morse-keys-addon.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`; the build writes `dist/tarkovfieldbook-morse.zip`.
- In the chat's Morse section: choose a Morse key and a send key (Escape leaves a key as it was; the same key for both is refused), and a speed. Key with the chat closed: the bar above the app shows the letters; the send key sends once you share with a friend, and says to share first before that. In the chat's box, a key that types letters types.
- The add-on: download it from the chat, unpack, load it unpacked in Chrome or Edge, reload the app: the chat says it is installed. With the game (or another program) in front, Ctrl+Shift+1 and 2 key a dot and a dash, and Ctrl+Shift+3 sends.
- After the deploy, the zip downloads from the site, and the app still starts without a network.

- In the same pull request, the map: open a quest from its marker (or the list), then click the map's free ground: the quest and the card close and every marker shows; dragging the map leaves it open.

**What to review**
- `src/app/morseKey.ts`; the keys' effect and `KeyerBar` in `src/App.tsx`; the key choice in `src/overlays/ChatSheet.tsx`; the tones in `src/app/morse.ts`; `extension/`; `scripts/addon/plugin.ts`; the `.zip` line in `scripts/pwa/sw.js`; `selectOnMap` in `src/pages/MapPage.tsx`.

### SDE → QA / review (a quest's marker opens the quest in the map's list)

**Feature:** a quest's marker opens the quest in the map's list (see `.10x/decisions/sde/map-marker-opens-quest.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- On a map with active quests, the panel open: a quest's marker shows its card and opens the quest in the list (the quests tab, its row open, brought into view in a long list); the map does not move. A wiki marker leaves the list as it is.
- With the panel folded away (a phone's default), a marker shows its card and the list is unchanged when it is opened.

**What to review**
- `selectOnMap`, `reveal` and its effect, and `rowRef` in `src/pages/MapPage.tsx`.

### SDE → QA / review (the chat button always shows, and the chat says what it takes)

**Feature:** the chat button always shows, and the chat says what it takes (see `.10x/decisions/sde/friends-chat.md`, "Later changes")

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- On the site, with no shares and no friends: the chat button is in the top bar; the chat says "Ingen att chatta med än." and how, and "Dela med en vän" opens Dela och synka.
- A friend whose app is older (their share has no chat room): the chat names them as needing the latest version. Once their app has it, the line goes and their messages show.
- On a phone: the note's "Dela med en vän" sits on its own line, under the text.

**What to review**
- `ChatButton` in `src/App.tsx`; `chatting` and `behind` in `src/overlays/ChatSheet.tsx`; the texts `chat.nobody`, `chat.howTo` and `chat.notYet`; `.chatfoot > .chatnote` in `src/styles/more.css`.

### SDE → QA / review (a live chat between friends, with Morse code)

**Feature:** a live chat between friends, with Morse code (see `.10x/decisions/sde/friends-chat.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`; `cd sync && npm ci && npx wrangler deploy --dry-run` builds the server with both Durable Object classes.
- After the merge, the workflow **Deploy the sync server** runs (the `Room` class is declared in `exports` in `sync/wrangler.jsonc`, like `Profile`); check its log, then the site after the Pages deploy.
- Two players who share with each other (Dela och synka): a chat button shows in the top bar. One writes (Enter sends): the message shows with its time once the server has it; the other gets a toast, a count on the button, and hears it as Morse code with a bar that can stop it. Opening the chat clears the count.
- The chat's "Morse" section: turning off "Låt vänner höra mina meddelanden som morse" makes the friend's app keep quiet for your messages; "Spela vännernas nya meddelanden som morse" off keeps yours quiet; with "Spela morse i raidläget" off, raid mode on the map keeps it quiet, and on again it plays.
- On a computer, with the installed app behind the game: a friend's message is heard (after one click in the app since it opened, where the browser asks for that).
- No network: a message counts as not sent after 10 seconds and can be sent again; the chat connects again by itself.
- Stop sharing with a friend: that friend's app no longer gets your messages (their chat button goes when no one else's room is left); the friends who are left keep chatting with you.

**What to review**
- `Room`, the claim, the `gone` mark and the alarm in `sync/worker.ts`, and the routes in `toRoom`.
- `ensureRoom`, `replaceRoom`, the room in `adopt`, `devicePayload` and the shares' view in `src/sync/engine.ts`; `newerRoom` in `src/sync/merge.ts`.
- `src/sync/chat.ts` (connections, reconnects, confirmations by tag, what plays as Morse code) and `src/app/morse.ts` (the audio clock).
- The chat panel `src/overlays/ChatSheet.tsx`, the button and the Morse bar in `src/App.tsx`, `raiding` set by `src/pages/MapPage.tsx`, the content security policy in `vite.config.ts`.

### SDE → QA / review (ending raid mode takes the position off the map, for friends too)

**Feature:** ending raid mode takes the position off the map, for friends too (see `.10x/decisions/sde/raid-end-clears-position.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- Chrome or Edge on a computer, with the Screenshots folder followed and raid mode on: take a screenshot, then press "Avsluta" in the raid bar (or the map's raid button). The dot goes at once, the chip says "Ta en skärmdump i spelet …", and the folder is still followed; the next screenshot shows at once. Reload within 30 minutes: the ended raid's position does not come back.
- In raid mode, open another map (the map's picker, Ctrl K, or Back): no position there, nor back on the first map, until the next screenshot. Leaving for the quests page and coming back keeps it.
- With a friend who has the player's share: the friend's dot of the player goes within about 20 seconds of "Avsluta" (the friend's map open).
- A banner on the map (offline, or the update banner) with raid mode on: it lies below the raid bar and the chip, and "Avsluta" can be clicked; on a phone too.

**What to review**
- `clearShot` and `ended` in `src/app/shots.ts`, and `shotOrder` in `src/map/position.ts`.
- The `null` path in `watchPosition` (`src/sync/position.ts`), and `setPosition` writing at once when the position goes (`src/sync/engine.ts`).
- `endRaid` and the raid effect that sees another map open, in `src/pages/MapPage.tsx`; the banner offsets in `src/styles/more.css`.

### SDE → QA / review (the app on a computer, kept up to date, with sync in the installed app)

**Feature:** the app on a computer, kept up to date, with sync in the installed app (see `.10x/decisions/sde/desktop-app-and-updates.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- Chrome or Edge on a computer, the built site: the menu on the left has "Installera appen"; it installs the app in a window of its own, and the button goes. The app's icon in the taskbar has Karta, Quests, Hideout and Föremål; with the app open, a shortcut brings that window forward on its page, and the icon alone leaves the page as it is. The window's title names the page.
- Safari on a Mac and Firefox: Settings › Inställningar › Hjälp says where the browsers have the install ("Ingen knapp? …").
- Leave the app open across a deploy (or the nightly data run): within 30 minutes a banner offers the newer build ("Uppdatera" loads it, "Senare" puts it away until the next build). Hide the app for 10 minutes or more and show it again: it loads the newer build by itself. Settings › Speldata › "Leta efter ny data" loads it at once or says the app has the latest.
- The app and a browser tab on the same computer: tick a quest in one, and it shows in the other at once; tick one in each and both are kept. A friend added in the tab shows in the app.
- An iPhone or iPad with the app on the home screen: Dela och synka › Dina enheter (sync off) has a field for the link from the other device; pasting it opens the dialog to sync this device.
- On a phone, the update banner on the map lies on a solid colour beside the map's buttons.

**What to review**
- `src/app/updates.ts` (when the app looks and when it loads), `version.json` in `scripts/pwa/plugin.ts`, and in `scripts/pwa/sw.js` its pass-through and the page asked of the server on every start (`no-cache`); the build id in `vite.config.ts`.
- `src/app/windows.ts` and the `fromOtherWindow` check in `watchProgress` (`src/sync/engine.ts`).
- `openLaunches` in `src/app/pwa.ts`, and `launch_handler`, `handle_links` and `shortcuts` in `public/manifest.webmanifest`.
- `isReloading` in `src/app/ErrorBoundary.tsx`, and `loadNewer` in the `vite:preloadError` handler (`src/main.tsx`).
- The banner, the menu's button and the title in `src/App.tsx`; `CheckUpdate` and the install help in `src/overlays/SettingsSheet.tsx`; `PasteLink` in `src/overlays/SyncTab.tsx`; the banners on the map in `src/styles/more.css`.

### SDE → QA / review (the position follows the screenshots by itself, and friends see it)

**Feature:** the position follows the screenshots by itself, and friends see it (see `.10x/decisions/sde/position-follow-and-share.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- Chrome or Edge on a computer, a build with `VITE_SYNC_URL`: on a map, "Din position", pick the Screenshots folder, take a screenshot in the game (or put a file named like one in the folder): you show up within 3 seconds. Reload: you are followed again without a click, or the map offers "Visa" once; that click shows no folder picker.
- Share and sync: "Visa vännerna var du är" is on. Make a link for a friend and open it in another browser profile; follow the screenshots there too, open the same map: your dot shows there in your colour with "Namn · nyss" within about 20 seconds, and moves with each new screenshot. Your own chip says "· dina vänner ser den".
- Turn the switch off, or stop showing your position: the friend's dot goes within 20 seconds. A screenshot older than 30 minutes is not shown to friends.
- A phone: no switch (it cannot read the folder), but a friend's dot shows on its map.
- A long chip (no screenshots in the folder) stays beside the panel on a computer.

**What to review**
- `resumeShots`, `follow` and the flag in `src/app/shots.ts` and `src/app/logsFolder.ts`.
- `watchPosition` and `mapShown` in `src/sync/position.ts`: which map a screenshot is placed on.
- `readPosition` and `FriendPayload.pos` in `src/sync/merge.ts`; `setPosition`, `sharedPosition`, `setSharePosition` and `refreshFriends(all, every)` in `src/sync/engine.ts`.
- `friendsHere` in `src/sync/friends.ts`, the dots in `src/pages/LMap.tsx`, and the faster reads and the chips in `src/pages/MapPage.tsx`.

### SDE → QA / review (the chosen quest row slid under the next one)

**Feature:** a fix after the review: the chosen quest row slid under the next one (see `.10x/decisions/sde/improvements-batch-1.md`, "Later fixes")

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- Quests, on a computer: click a quest in the list. Its row keeps its height, with the accent border round the whole row, and the next row starts below it. The same with J and K.
- A touch screen wide enough for the list and the details side by side (a tablet across): the same.
- The list boxes (the quests page's order and map, and the first visit's last quest per trader) look as before.
- A map: click a marker. It grows and gets its ring on the same spot, not 12 px to the right.

**What to review**
- `select.sel` in `src/styles/app.css` and in the touch rules of `src/styles/more.css`.

### SDE → QA / review (improvements, step 4, second part: where cultists appear)

**Feature:** improvements, step 4, second part: where cultists appear, as circles from the wiki's page Cultists (K4's circles, see `.10x/decisions/sde/improvements-batch-4.md`, "Part 4"), on top of K6 and K3b in the same pull request

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- `npm run data` (real data): no "Cultist areas left out" warning; `public/data/maps.json` has `cultists` on customs, woods, shoreline, factory and ground-zero.
- Customs: the layer panel's "Kultister" (2 markers and 1 area: 3), turned on, draws three dashed purple circles over the construction area, with both cultist markers inside, and the panel says what the wiki says. A click on a circle opens its card with the page's words, when, and the page's picture, which opens large.
- Woods (the village in the north, the rocks south-east of it, the checkpoint west of the sawmill) and Shoreline (the roadblock, the health resort): each cultist marker inside a circle.
- Factory and Ground Zero: no circles; the panel says "everywhere" (Night Factory, level 21+).
- A phone: tap a circle (not a marker): its card opens above the map.

**What to review**
- The circles in `scripts/data/cultist-areas.json`, against the page's pictures (the project's files, `granskning/backup/research/cultists-2026-12-14/`), above all Customs', placed by hand.
- `addCultists` in `scripts/data/build-maps.ts` (only for the picture the circles were placed on) and its warning in `scripts/fetch-data.ts`.
- The circles and their clicks in `src/pages/LMap.tsx` (the `area` selection), the card, the layer row and its count, and the panel's words in `src/pages/MapPage.tsx`.

### SDE → QA / review (improvements, step 4, second part: which objective a guide's place is for)

**Feature:** improvements, step 4, second part: which objective a guide's place is for, approved by hand in a review view (K3b, see `.10x/decisions/sde/improvements-batch-4.md`, "Part 3"), on top of K6; the cultist circles follow in the same pull request

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- `npm run data` (real data), then `npm run places:review` and http://localhost:5199: the list (99 quests on a map), the map filter and the search; a quest's objectives with their states; the map with the numbered pins, and a guide picture beside it.
- Tick another objective for a pin: it asks for a why, then says "Sparas för mål …"; Spara changes only that quest and map in `scripts/data/objective-places.json`. "Lägg till en plats" and a click on the map add a place; "Ta bort" removes it.
- `npm run data` again: no "Approved places that no longer apply" warning. On the map, Provocation (Interchange) shows its places under each objective, and Golden Swag's room 303 (Customs) is under both objectives, its card saying "Platsen hör till alla de här målen".
- http://127.0.0.1:5199 works too; a request with another host name gets 403.

**What to review**
- `applyPlaces`, `isPlace` and `placesCheck` in `scripts/data/objective-places.ts`, and where `buildMapData` and `placesWarnings` use them.
- `propose` and `reviewCases` in `scripts/guide-places/proposals.ts`; `savePlaces`, `isSaved` and the host and origin checks in `scripts/guide-places/review.ts`.
- `pinObjectives` and `pinChoices` in `src/map/quests.ts`, and their use in `src/pages/MapPage.tsx`.
- The 57 approvals and their `why` in `scripts/data/objective-places.json`.

### SDE → QA / review (improvements, step 4, second part: the containers that may hold what you need)

**Feature:** improvements, step 4, second part: the containers that may hold what you need (K6, see `.10x/decisions/sde/improvements-batch-4.md`, "Part 2"), built on top of step 7's second part; K3b and the cultist circles follow in the same pull request

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- A map with containers (Customs): "Behövs" in the layer presets shows the container types that may hold an item you need for open quests and the next hideout levels, and the caches. In the layer panel each such type shows how many; "Det du behöver" chooses them again after "Alla".
- Click a container: its card lists "Kan innehålla det du behöver", with what is left of each item. Mark an item found: it leaves the list.
- The panel's "Föremål" tab: an item with places on this map has a target button; it shows only those types (and caches) and flies to them, with a toast that names them.
- A phone: open the panel, then show an item's places; they appear above the panel. The map's buttons stand in two columns above the open panel and one column when it is folded; folding the panel lets the map slide back.
- A build without `items.json`: no "Behövs", no counts, no buttons, the map as before.

**What to review**
- `placeKey`, `markerPlaces`, `lootByPlace` and `lootAt` in `src/map/loot.ts`; the names `SAME` makes one.
- `limit` and the fly in `src/pages/LMap.tsx` (the bounds set again when the panel opens or closes; a fly no wider than the map).
- The two-column rule for `.mtools .grp` in `src/styles/more.css`.

### SDE → QA / review (improvements, step 7, second part: where items are found, crafts and barters)

**Feature:** improvements, step 7, second part: where items are found, and the crafts and barters that give them (F10, F13, see `.10x/decisions/sde/improvements-batch-7.md`), built on top of step 5

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- The deploy run: `public/data/items.json` is written ("… crafts, … barter trades, places for … items"), with no "No crafts" or "No barter trades" warning, and `src/snapshot.test.tsx` passes its `items.json` check.
- Items: pick an item the hideout needs (corrugated hose, gas analyzer): "Så får du tag på den" lists where it is found, the crafts and the trades, with what each takes and what still holds it back. Set the station or the trader's level and mark the quest done: the line says "Tillgänglig för dig nu". On a phone, picking an item in the list scrolls to the panel.
- Hideout: a station's "Tillverkning" card lists its crafts by level, with search; "Räkna ned" on a craft starts its countdown with the item's name and time, the toast's "Ångra" removes it, and the other buttons wait while it runs. A level card says how many crafts it adds.
- A build without `items.json` (an old data folder) works as before, without the new parts.

**What to review**
- `parseCrafts`, `parseBarters`, `tradeItems` and `unlockOf` in `scripts/data/wiki-trades.ts`, and `foundIn` in `scripts/data/wiki-places.ts`, against the real tables.
- `buildItemData` in `scripts/data/build-items.ts` (the ids, the tool icons) and `itemRefs` in `scripts/data/build.ts`.
- `GetIt`, `CraftRow` and `useLocks` in `src/app/Trades.tsx`, and `Crafts` in `src/pages/Hideout.tsx`.

### SDE → QA / review (improvements, step 5: the position from a screenshot)

**Feature:** improvements, step 5 of 7: the player's position on the map from a screenshot (F3, see `.10x/decisions/sde/improvements-batch-5.md`), built on top of step 6; F2 (which map the log says) waits for the owner's log folder

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- Chrome or Edge on a computer, Customs: "Din position" asks for a folder; pick the game's `Documents/Escape from Tarkov/Screenshots`. Take a screenshot in a raid (Print Screen): the white dot shows where you stand, the beam where you look, and the status says "Du, enligt skärmdumpen från …".
- Open another map: the status says the screenshot was not taken there; Terminal says it cannot show a position. Stop with the cross; the next click uses the same folder (after a reload the browser may ask for its permission again).
- A folder without screenshots offers "Välj mapp" and says where the game saves them. Firefox or a phone: no button.
- The deploy run: no "Map pictures changed" warning while the wiki keeps its pictures.

**What to review**
- `parseShot`, `headingOn` and `placeShot` in `src/map/position.ts`; whether the rotation's order and direction match a real screenshot.
- `followShots` in `src/app/shots.ts` (the remembered folder, a refused permission, polling and focus), and `addPositions` in `scripts/data/build-maps.ts`.

### SDE → QA / review (improvements, step 6: share and sync with friends)

**Feature:** improvements, step 6 of 7: share and sync with friends (see `.10x/decisions/sde/improvements-batch-6.md`), built on top of step 7

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`, and `cd sync && npm ci` for the server.
- Locally: `cd sync && npm run dev`, then `VITE_SYNC_URL=http://localhost:8787 npm run dev`. Settings → Dela och synka: turn sync on, open the device link in another browser, choose merge or replace; a tick on one reaches the other within a minute (at once on coming back to the tab).
- Make a link for a friend and open it in a third browser: add the friend, share back with a name; the first browser adds that link. The map shows "Med vänner", "Också …" on shared quests, dots on their pins, "Vänners quests här"; the overview has the "Med vänner" card.
- Stop a share: that friend's link says it no longer shares; the other friends keep theirs. Remove a friend and undo.
- A build without `VITE_SYNC_URL` shows no sharing at all, and a `#/friend/…` link says the site has no server.
- After the owner's setup: the "Deploy the sync server" run, then the site with `SYNC_URL`; the CSP allows the server and nothing else new.

**What to review**
- `sync/worker.ts` (tokens, versions, the 180-day alarm, origins) and `src/sync/crypto.ts`.
- `mergePayload`, `union` and `readRemoved` in `src/sync/merge.ts`; `round`, `adopt`, `leave` and `restart` in `src/sync/engine.ts` (no share is written after it was stopped).
- `parseLink` and `readLink` in `src/app/route.ts`, and the link effect in `src/App.tsx` (the key leaves the address at once).

### SDE → QA / review (improvements, step 7: hideout and offline)

**Feature:** improvements, step 7 of 7: hideout and offline (see `.10x/decisions/sde/improvements-batch-7.md`), built in part on top of step 4 (pull request); where items are found and crafts and barters follow in a second pull request

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- The built site, once with a network: then without one (the browser's offline mode), reload and open the overview, quests, items, hideout, a map, the Story and the goals. All open, with "Inget nät: appen visar datan den sparade, från …".
- Chrome or Edge: Settings offers "Installera som app"; installed, the app opens in its own window. iPhone: Settings says how to add it to the home screen.
- Hideout: "Starta bygget" on a level with a build time counts it down; a station that makes things takes a name and a time; "Ändra tid" and "Ta bort" work. The stations with a countdown come first, and the overview lists them.
- Allow notifications, set a countdown a minute ahead: a toast and a notification from the system come when it is done; a click on the notification shows the app. Close the app before one ends: the next start says it is done, once.

**What to review**
- `fresh`, `saved` and `picture` in `scripts/pwa/sw.js` (what is saved, and when the save answers), and `workerSource` in `scripts/pwa/plugin.ts`.
- `untold`, `useTimerAlerts`, `tell` and `notify` in `src/app/timers.ts`, and `buildLevel` with `countdown` in `src/app/actions.ts`.

### SDE → QA / review (improvements, step 4: the map)

**Feature:** improvements, step 4 of 7: the map (see `.10x/decisions/sde/improvements-batch-4.md`), built in part on top of step 3 (pull request); the cultist circles, items on the map and more guide places follow in a second pull request

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- With live data, Woods: open Search Mission in the panel; its objective has a button to its places, and the place's card says "Mål 1 av 2" and ticks the objective.
- Interchange, Fuel Crisis: a place that could be for several objectives offers each of them, and is done once they all are.
- Streets: Lager → Behållare lists the types, the most common first; choosing PC and Toolbox shows only those, "Alla" shows all again.
- The layers "Kultister", "Raiders, rogues och Black Division" and "Prickskyttar" each draw their own markers with their own glyph.

**What to review**
- `linkPins` and `pinChoices` in `src/map/quests.ts` (when a place is linked to one objective, and the words that do not count).
- `boxType` in `src/map/layers.ts` and the type list in the layer panel of `src/pages/MapPage.tsx`.

### SDE → QA / review (improvements, step 3: data)

**Feature:** improvements, step 3 of 7: data (see `.10x/decisions/sde/improvements-batch-3.md`), in a pull request on top of step 2 (live, #8)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- The deploy run after the merge:
  - its summary has the count tables against the published data;
  - "game ids" says where the ids came from (tarkov.dev, published or table);
  - the warnings list what needs work by hand.
- A run by hand with `allow_drop` writes even when a count drops.
- The live site the day after: Settings → Speldata shows "Ändringar i questarna de senaste 14 dagarna" once a quest changed on the wiki. A profile with progress then gets "Nytt i datan" on the overview, and "Okej" hides it.
- Items with live data: "Hand over any 10 items from the Food category" (Acquaintance) is a row with a hand icon and a counter.
- Hideout: Bitcoin Farm level 2 lists Bitcoin Farm level 1.
- The log folder: a quest newer than August 2026 is recognised if tarkov.dev has its id.

**What to review**
- `buildGameIds` and `matchGameTasks` in `scripts/data/game-ids.ts`.
- `findDrops`, `questChanges` and `rollChanges` in `scripts/data/compare.ts`, and the order of work in `main` of `scripts/fetch-data.ts` (nothing is written before the drop check).
- `patchWarnings` and `guideCheck` in `scripts/data/checks.ts`.
- `textItems` and the hideout's level before in `scripts/data/build.ts`.

### SDE → QA / review (improvements, step 2: quests and planning)

**Feature:** improvements, step 2 of 7: quests and planning (see `.10x/decisions/sde/improvements-batch-2.md`), on main and live (#8)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- A quest's details: "Pågår" marks it started (toast with undo); the list gets a "Pågår" tab and a chip on the row; marking it done takes the mark away.
- The overview with live data: start a quest on another map than the best one; that map becomes the best, with "1 påbörjad" among the reasons. The map panel shows the started quests with a switch to all active ones.
- `#/goals/kappa` with live data: level 42 (Ragman LL4), LL4 with seven traders, Fence's reputation, 44 items for The Collector; ticking a quest or counting an item updates it. `#/goals/lightkeeper`: LL3 with six traders and the Tour chapter note.
- The hideout: "Skills för hideouten" says not counted; entering one level counts all, and Water Collector 2 shows "Kräver Attention nivå 3" until Attention is 3.
- The log folder with a quest started last: it is started after "Uppdatera min profil", and what it needs first is done.

**What to review**
- `mapWorth`, `goalChain` and `goalPlan` in `src/domain/plan.ts`, and where `buildModel` uses them.
- The started mark through `markTasks` and `setStarted` (`src/state/store.ts`), the log import (`apply` in `src/overlays/SettingsSheet.tsx`) and `applyLiveEvent` (`src/app/live.ts`).

### SDE → QA / review (improvements, step 1: design and safety)

**Feature:** improvements, step 1 of 7: design and safety (see `.10x/decisions/sde/improvements-batch-1.md`), on main and live (#7)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- On a phone (or 390 × 844): the map starts zoomed in around the open quests above the panel and "Visa hela kartan" shows it all; check boxes, chips and the LL buttons are easy to hit.
- Ctrl K and type "gas analyzer" at once on a fresh page: nothing is lost; "dorms" finds quests whose objectives are there.
- Open search or the settings panel and press Back: it closes and the page stays. Open a panel, go to another page, press Back: the page before.
- Mark two quests done, undo the first toast: the second stays done.
- Seasonal mode, Settings: "Ny säsong" archives the season and starts over; bring it back, remove it, undo each.
- Chrome or Edge: follow the game, reload: it follows again, or the top bar's "Fortsätt följa" asks.
- Settings → Backup: save a copy, the date shows; with `tarkovfieldbook.backupAt` 15 days back the overview reminds.
- The built site with live data: no CSP errors in the console, map pictures and station pictures load.
- After the merge: the next scheduled run's keepalive job succeeds.

**What to review**
- `src/app/back.ts` together with `go` in `src/app/route.ts` (history steps for panels).
- `undoPatches` and `applyPatches` in `src/state/profile.ts`, and `restore` in `src/app/actions.ts`.
- `start` in `src/pages/LMap.tsx` (the phone's first view).
- `CSP` in `vite.config.ts` and the `keepalive` job in `.github/workflows/deploy.yml`.

### SDE → QA / review (faction, level and loyalty from the log)

**Feature:** faction, level and loyalty from the game's log (see `.10x/decisions/sde/redesign.md`, "Faction, level and loyalty from the log"), on main (#6)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- With live data, Get from the game with a real Logs folder: the summary names the faction if a BEAR-only or USEC-only quest is in the log, and the lowest level and loyalty levels the logged quests need, with the quest that needs them; "Uppdatera min profil" raises them and never lowers them.
- A folder that also has an older wipe's sessions (another profile id in the application log): only the newest character's quests count, and the summary says how many older events it left out.
- Following the game in Chrome or Edge: accepting a quest that needs a higher loyalty level raises it and the level, with a toast that says why.

**What to review**
- `summarize` and `logHints` in `src/app/logs.ts` (which character counts; the faction, level and loyalty a quest gives) and `raiseProfile` in `src/app/live.ts`.

### SDE → QA / review (redesign)

**Feature:** redesign (see `.10x/decisions/sde/redesign.md`), on main (#5)

**What to test**
- `npm ci && npm run data:fixtures && npm run lint && npm run typecheck && npm test && npm run build`.
- Saved progress from the live site stays: open the new version in a browser that has progress, and the profile, quests, hideout levels, item counts, style and language are the same; no first-visit questions, a "What's new" button instead. A new browser gets the first visit (mode, faction, level, quests done, or the example profile, which can be undone).
- With live data: mark a quest done in Quests, see the toast with what opened and undo it; Ctrl K and "nivå 25" sets the level; `#/settings` opens the settings panel; export and import a file.
- The map with live data: Interchange and Customs fit beside the panel and the tools, and the fit button does the same; layer presets; Interchange's Caches layer shows 88 caches; Reserve's says the wiki has no places; raid mode; the Items tab ticks items while the map is open; on a phone the panel folds to the bottom.
- Get from the game: choose a real Logs folder (Escape from Tarkov/Logs) and check the counts per mode against your quests.

**What to review**
- `buildModel` in `src/app/model.ts` (what every page reads) and `src/app/actions.ts` (marks and their undo).
- `parseSession` in `src/app/logs.ts` against a real log folder.
- `sanitize` in `src/state/profile.ts` (old saved settings count as onboarded).
- The fit and drag limits in `src/pages/LMap.tsx`.

### SDE → QA / review (quest-requirements and the second look at the maps)

**Feature:** quest-requirements (see `.10x/decisions/sde/quest-requirements.md`) and the second look at the maps (`.10x/decisions/sde/quest-map.md`, "Second look at the maps"), on main, rebased on the quest sorting and clearer buttons (#2)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`.
- With live data, a new PvP profile at level 1: Acquaintance (Jaeger) is locked by "Introduction (klar)", Honest Review by "A Helping Hand (påbörjad)"; Introduction's reward says "Låser upp handlaren Jaeger".
- Mark The Huntsman Path - Sadist done: A Difficult Choice is locked with a red "Antingen detta eller The Huntsman Path - Sadist", leaves the map and its keycards leave the item list.
- Key Partner's requirement chip reads "Hindsight 20/20 (klar, +6 h)".
- The map: on Lighthouse with Make Amends - Security only maybe, the list has "1 kanske aktiv" and choosing it shows its 4 pins; To the Light - The Other Side on Reserve shows all 4 pins beside the panel.

**What to review**
- `needed` in `scripts/data/build.ts` (what each quest needs before it, either-or quests included), and the choice pairs.
- The zoom-out in `flyBeside` (`src/views/map/LeafletMap.tsx`), which lowers the map's least zoom.

### SDE → QA / review (quest-map, the review of all active quests' places)

**Feature:** quest-map, the review of all active quests' places (see `.10x/decisions/sde/quest-map.md`, "Review of all active quests' places"), on main

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`; `npm run data` with network writes `public/data/maps.json` with about 600 pins, 386 of them marked in guide pictures.
- With live data: Chumming on Customs shows the dorm kitchen ring on the third floor inset; This Tape Sucks shows the Labyrinth's torture room east of Ariadne's Path; Viewer and Proper Comeback show the Shoreline pier lighthouse and the Factory office stairs (camera opens the placement photo); From Hand to Hand and Drug Trafficking show one ring, at the drug lab; Big Sale shows five stores on Interchange's mall insets.
- `scripts/guide-places/export.py` on the research run's `marks.json` with the committed `review.json` gives the committed `guide-places.json` (345 places in 224 pictures).

**What to review**
- The `add` places in `scripts/guide-places/review.json` against the pictures (each has why); the new `drop` for DrugLabMap.png.
- `guidePictures` reading every Guide section (`scripts/data/wiki-pages.ts`).

### SDE → QA / review (quest-map with the guide places)

**Feature:** quest-map with the guide places (see `.10x/decisions/sde/quest-map.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`; `npm run data` with network also writes `public/data/maps.json` and logs its pins, of which how many are marked in guide pictures (it reads `scripts/data/guide-places.json`).
- In the app (`#/map/customs` with the sample data): the Checking quest shows a camera pin with a dashed ring, "marked in the guide picture" in its place list, and the camera button opens the picture.
- With live data: Fuel Crisis on Interchange flies to its four places beside the panel, none under it; Supply Plans on Woods shows the sawmill cabin's ring.
- `scripts/guide-places/`: candidates.ts gives the same 332 pictures as the research run; read_marks.py and export.py on that run's matches give the committed file exactly.

**What to review**
- `markedPins` in `scripts/data/build-maps.ts` (numbering, places near known pins skipped).
- The drag limits in `flyBeside` (`src/views/map/LeafletMap.tsx`).
- The review decisions in `scripts/guide-places/review.json`.

### SDE → QA / review (quest-map, before the guide places)

**Feature:** quest-map (see `.10x/decisions/sde/quest-map.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`; `npm run data` with network also writes `public/data/maps.json` and logs its maps, markers, pictures and pins.
- In the app (`#/map/customs`): the wiki's map picture fills the box and zooms and drags; layers turn markers on and off; choosing a quest in "active quests here" flies to its pins beside the panel and shows objectives, what to bring and guide pictures; a picture opens large and Escape closes it; full screen and back; the same on a phone (panel under the map, at the bottom in full screen).
- A map without an interactive map or with `maps.json` missing shows a message, and the card below still works.

**What to review**
- `questPins` in `scripts/data/build-maps.ts`: which markers become pins.
- `flyBeside` and `coveredBy` in `src/views/map/LeafletMap.tsx`.

### SDE → QA / review (wiki-only)

**Feature:** wiki-only (see `.10x/decisions/sde/wiki-only.md`), on top of phase-2-wiki-events-season

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`; `npm run data` with network reads the wiki once and writes three snapshots, one log line per mode.
- In the app: map cards (picture, extracts with conditions, keys, links to the wiki's interactive map); station pictures in the hideout and trader portraits in the quest filter; footer and Settings name only the wiki.
- Saved progress: load the published site with existing progress, deploy this version, reload: quests, trader levels, hideout levels and item counts stay (version 1 → 2 migration). Import an export made before the switch.

**What to review**
- `scripts/data/build.ts`: objective types, quest items, Kappa and Lightkeeper chains, per-mode values.
- `src/state/legacy.ts` and the async `migrate` in `src/state/store.ts`.

### SDE → QA / review (wiki-first, superseded by wiki-only)

**Feature:** wiki-first (never released; its note was replaced by `.10x/decisions/sde/wiki-only.md`), on top of phase-2-wiki-events-season

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`.
- In the app: a quest card's "The wiki and tarkov.dev differ" table has a ✓ on the value used, and the card follows it (BP Depot in the sample data needs level 7); hideout build times and map raid times follow the wiki; quests only the wiki has show "From the wiki"; quests waiting for a story chapter or Scav karma are under "maybe".

**What to review**
- `preferQuest` and `wikiRequires` in `scripts/data/wiki.ts`: previous-quest rebuilding (statuses, faction versions, removed quests).
- `preferLocation` and `preferStationLevel` in `scripts/data/wiki-compare.ts`: what is kept from tarkov.dev.

### SDE → QA / review (phase 2 wiki check, events, seasonal mode)

**Feature:** phase-2-wiki-events-season (see `.10x/decisions/sde/phase-2-wiki-events-season.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`; `npm run data` with network writes three snapshots and logs the wiki numbers per mode.
- In the app: Season in the mode picker keeps its own progress; the Event filter groups quests under each running event with dates, days left and rules; a quest behind a counter shows "Completed LLn <trader> quests: x of y" and unlocks when enough are marked done; "The wiki says otherwise" on quest cards, hideout levels and map cards; Settings lists removed quests and the difference counts.
- With the wiki unreachable (`--no-wiki` or no network to Fandom) the app works and Settings says the wiki check is missing.

**What to review**
- `scripts/data/wiki-pages.ts` parsing against live wiki pages (requirements bullets, seasonal change notes, events page notice).
- `src/domain/quests.ts`: tier counters, `anyTask` and `note` reasons.

### SDE → QA / review (phase 0 foundation, data source)

**Feature:** phase-0-foundation, data source (see `.10x/decisions/sde/phase-0-foundation.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`.
- The deploy run's "Fetch game data" log: records per kind, unresolved ids, untranslated texts.
- On the published site, Settings → Game data: source tarkov.dev, no failed parts.

**What to review**
- `scripts/data/json-api.ts` key names against the live json.tarkov.dev files.
- `src/domain/quests.ts` handling of `active` requirements.

### SDE → QA / review (phase 0 foundation, GraphQL data source)

**Feature:** phase-0-foundation (see `.10x/decisions/sde/phase-0-foundation.md`)

**What to test**
- `npm ci && npm run data:fixtures && npm test && npm run build`.
- In the app: choose faction and level, mark quests done and watch the next ones unlock; "done, with all earlier quests" on a locked quest; hideout levels and the next/all totals; ticking items; PvP and PvE kept apart; language and style switches; export, import and reset in Settings.
- After the first deploy, check Settings → Game data for parts that failed against the live API.

**What to review**
- `scripts/data/queries.ts` field choices against the live tarkov.dev schema.
- `src/domain/quests.ts` handling of `active` requirements.
