# A quest's marker opens the quest in the map's list

The owner's ask of 14 Dec 2026: "Kan du ändra på kartan att när man klickar på en questmarkör så öppnas questen i listan bredvid också?"

## What was built

- **The marker opens its quest in the list** (`selectOnMap` in `src/pages/MapPage.tsx`, the map's `onSelect`): choosing a quest's pin on the map still shows the place's card, and now also opens that quest in the panel beside the map, as choosing it in the list does: the quests tab comes forward if another tab showed, the quest's row opens with its objectives, places and pictures, and the map dims the other quests' markers. A friends' quest's marker marks its row under the friends' quests the same way. Other markers (the wiki's, the cultists' circles) leave the list as it is.
- **The map stays put**: choosing the quest in the list flies to all its places; from its marker it does not, since the player is looking at that place already.
- **Into view**: the opened row comes to the top of the list when it is out of view, or when it runs out of view below and is not near the top already (an effect on `reveal`, with the rows kept by quest in `rows`).
- **Only where the list shows**: with the panel folded away (the default on a phone), a marker shows its card and changes nothing in the hidden list, so no quest is opened and no markers dim without the list in view.

## Deviations, trade-offs and risks

- On a phone with the panel open, the place's card lies over the panel, as before: the opened quest shows once the card is closed.
- Opening the quest dims the other quests' markers until the quest is closed in the list, as when it is opened there.
- Tests: 413 in 59 files. New app test: from the "Ta med" tab, a quest's marker brings the quests tab back with the quest open beside its card; a wiki marker leaves it; with the panel folded away the marker leaves the list alone. It fails without `selectOnMap` and without the folded-panel check. In Chromium with the built app: a computer, a short window with a long list (the row comes to the top from below and from above), and a phone with the panel folded and open; no console errors.

## Later changes

- **A click on the free ground closes it** (the owner's ask of 14 Dec 2026: "när jag har valt en questmarkör så questen öppnas vill jag att den stängs igen om jag klickar på en fri yta på kartan så alla markeringar syns igen"): the map's click on its free ground (`onSelect(null)`) now also closes the open quest, with the place's card, so no markers are dimmed. It applies to a quest opened from the list too, and with the panel folded away. Dragging the map is no click (Leaflet), so it leaves the quest open; the card's own ✕ closes only the card. The app test fails without it; in Chromium, a computer (click, and a drag first) and a phone (tap) both closed it, with no console errors.
