# Improvements, step 1: design and safety

Asked 13 Dec 2026: "Kan du kolla över hela projektet utan att kompromissa med något och komma med förslag på förbättringar i en lista där jag kan klicka i förbättringarna …". The review listed 55 proposals (artifact "TarkovFieldbook: förbättringsförslag"); the owner picked 41 and approved a plan of seven steps, one pull request each. This is step 1: U1–U9, K1, F7, F15–F18, O1 and O3.

The owner's standing rule for the steps: ask before any research or before reading the wiki, tarkov.dev or another site. Allowed already: temporary CI runs against the wiki, TarkovMonitor's source on GitHub, and quest ids from tarkov.dev (for D1). Step 1 needed none of them.

## What was built

- **U1 Larger touch targets**: on a touch screen (`pointer: coarse`) an invisible `::before` of at least 44 × 44 px covers check boxes, objective steps, filter chips, small buttons, segments, link buttons, LL buttons, map ranks, overview figures, chips, tabs, the search, the profile chip and the top bar's news and follow buttons; selects and fields are 44 px high. Nothing looks different.
- **U2 What's new**: the floating pill is gone. Returning players get a button with a dot in the top bar until they have seen the news; it opens the tour card under the top bar, a dialog that its close button or Escape closes (`src/app/news.ts`, `src/overlays/Tour.tsx`).
- **U3**: reward chips in the quest details wrap instead of being cut off.
- **U4 Back closes panels** (`src/app/back.ts`): the picture viewer, the keyboard help, search and the settings panel each add a history step when they open, and Back closes the topmost. Closing one in the app takes its step back (in a microtask, after the update). Going to another page while a panel is open replaces the step (`go` in `src/app/route.ts`), so Back never needs two presses. The tour has no step.
- **U5 Search keeps the first keys**: the search chunk loads when the browser is idle, and keys typed after Ctrl K before it is there are kept (`useUI.seed`) and put in the field. Search also matches the objectives' texts (places, items, quest items) through `src/app/search.ts`, and shows the matching objective under the quest.
- **U6 Same count**: the menu's quest badge shows the To do count (available and probably available), the same as the To do tab.
- **U7 Figures that lead right**: Kappa and Lightkeeper on the overview open the quest list with that filter (other filters cleared); the hideout figure opens the hideout filtered to stations that can be built, when there are any (`src/app/filters.ts`).
- **U8**: the quest header reads "Mechanic · du har LL2 · questen hör till LL1" (`detail.youHave`, `detail.tier`).
- **U9 Contrast and screen readers** (axe, eight styles × six pages, no findings): the faint text, accent and red tokens and the light styles' green, yellow, blue and FIR colours pass 4.5:1 (`src/styles/tokens.css`); quest rows are list items with the check box beside a link (no button inside a button); the map panel's and the settings panel's tabs follow the ARIA tabs pattern (`Tabs` in `src/app/ui.tsx`, `tabPanel` in `src/app/tabs.ts`); the visible text is part of the name of the profile chip, the map switcher, the picture quality button and the item counters; dialog headers are no longer `<header>` (each counted as a second banner); the quests page's headings moved up one level.
- **K1 The map on a phone**: the map starts zoomed in until the picture fills the free height, at most 2^1.5 times past the whole map, centred on the open quests' places in the part of the screen above the panel (`start` in `src/pages/LMap.tsx`). Markers are 0.8 times as large. "Visa hela kartan" shows the whole map. On a 390 × 844 screen the picture fills 83 % of the free height (about 27 % before).
- **F7 Remember the logs folder** (`src/app/logsFolder.ts`): the folder is kept in IndexedDB. If the player followed the game, the next visit follows again at once when the browser still allows it; otherwise a "Fortsätt följa" chip in the top bar asks with one click.
- **F15 New season with an archive** (`src/state/archive.ts`): in seasonal mode, Settings has "Ny säsong", which saves the season profile in an archive (at most 12 seasons, `tarkovfieldbook.archive`) and starts over. An archived season can be brought back or removed, each with undo. PvP and PvE are untouched.
- **F16 Undo only that change** (`ProfilePatch`, `undoPatches` and `applyPatches` in `src/state/profile.ts`): a mark keeps what it changed, and undo puts back only those values, so later changes stay.
- **F17 Error boundary** (`src/app/ErrorBoundary.tsx`): around each page (starts over on a new route) and, compact with a close button, around search and the settings panel. The card offers reload, try again, saving a copy of the progress, and the error message.
- **F18 Protect saved progress** (`src/app/backup.ts`): the app asks the browser to keep its data when there is progress, quietly at start where the browser does not prompt (not Firefox) and from a button in Settings everywhere. Fourteen days after progress was first seen or the last copy was saved, the overview reminds the player to save a copy; the reminder can be put off or turned off in Settings, which also shows the last copy and whether the browser keeps the data.
- **O1 Keep the daily update alive**: a `keepalive` job in `.github/workflows/deploy.yml` turns the workflow on through the API on each scheduled run, and the app shows a banner when the wiki data is more than three days old (`src/data/freshness.ts`).
- **O3 Map labels as plain text**: tooltips get text nodes (`text` in `src/pages/LMap.tsx`), and the built page gets a content security policy right after `<meta charset>` (`CSP` in `vite.config.ts`).

## Deviations, trade-offs and risks

- U2: of the two options in the proposal (a dot in the top bar, or a pill shown once), the dot was built; the tour card now opens under the top bar instead of covering the list.
- U9: in the light styles the faint text is now the same colour as muted text. Dialog headers are `div.hd`.
- K1: the zoom limit keeps a very wide map from being blown up; such a map may still not fill the whole height on a phone.
- O1: that turning the workflow on through the API restarts GitHub's 60-day count is assumed (the keepalive-workflow action does the same), not checked against GitHub's documentation, because that is research outside what the owner allowed. The three-day banner catches it either way. The job needs `actions: write`.
- O3: inline styles stay allowed (Leaflet and the map legend set colours in their markup); pictures load only from the site and `static.wikia.nocookie.net`, so a new picture host must be added to `CSP`. The dev server has no policy (hot reload needs inline scripts). The wiki's page links are plain links and need nothing.
- F7: Chrome and Edge only (the File System Access API); the browser asks again in a new session unless the player allowed it for good.
- F15: the archive is in localStorage like the rest; a private window keeps nothing, so the undo toast is the only way back there.
- F18: whether the browser agrees to keep the data is the browser's choice; Settings shows the answer.
- The main chunk is 510 kB (159 kB gzip), up from 497 kB (155 kB), so Vite warns about chunks over 500 kB. P4 in the review ("Mindre startpaket": one language at a time, Story and the map page on demand) would fix it; the owner did not pick it.
- Tests: 202 in 27 files, new ones for the archive, backups, data age, Back, the error boundary, undo patches, and six app tests for this step (overview figures and badge, keys typed before search loads, seasons, the backup reminder, the news button, tabs with arrow keys).

## Later fixes

- 14 Dec 2026, from the owner ("when you mark a quest on the quests page it overlaps"): U9 made the quest row a list item with a link and marked the chosen row with the class `sel`, which was also the list box's class (`.sel` in `src/styles/app.css`). The chosen row took the list box's height, 36 px (44 px on touch screens), so the rows below slid up under it. The list box's rules now apply only to `select.sel`. That also puts a chosen map marker back on its spot: since the redesign it took the list box's padding and was drawn 12 px to the right.
