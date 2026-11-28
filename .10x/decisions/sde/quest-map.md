# Own maps with the active quests

The owner asked (28 Nov 2026) for "en egen variant av kartorna som kan visa aktiva quests platser på kartan med bilder och information". "Active" is read as the quests that are available now for the player's faction, level and progress.

## What was built

- **Reading** (`scripts/data/wiki-places.ts`, `parseInteractiveMap`): the `Map:<location>` pages' JSON: the map picture and its size, the categories (each marker's kind from its category name and icon: PMC, Scav and shared extracts, transits, spawns, bosses, cultists and raiders, snipers, locked doors, keys, keycards, caches, loot, quest items, switches, guns, containers) and every marker with its position (y flipped for a bottom-left origin), title, text lines, links and picture. Guide pictures (`scripts/data/wiki-pages.ts`, `guidePictures`): galleries and thumbs in a quest's Guide section with their captions and subsection.
- **Building** (`scripts/data/build-maps.ts`, `buildMapData`, pure): `public/data/maps.json`, shared by the modes and loaded only with the map view: a plan per map (picture, size, markers; PMC and Scav twins of a shared extract become one marker), the guide pictures per quest (with the map a subsection names), and pins per quest (`questPins`). The wiki has no quest markers, so pins come from what objectives link or name: a key to find, hand over or sell is pinned where it lies, a key to use at its door; a boss to kill; loot and quest-item markers by link or title; extracts and switches the text names as whole words (`mentions`); "Required" keys of the item table give their doors. An objective that names a map is placed on that map only.
- **App** (`src/views/MapView.tsx`, `src/views/map/`): map chips with the number of active quests, a raid bar with what to bring (keys once, markers, items to plant), the map (Leaflet, CRS.Simple, lazy chunk of about 45 kB gzip; the wiki picture at 2048 px, a sharper one past that zoom; the box follows the picture's shape, and fills its height on a phone), layers with counts, the list of active quests here with pin and picture counts, a detail panel over the map's corner (under it on narrow screens) with objectives and their pins, what to bring, the places and the guide pictures, and a lightbox. Choosing in a list flies to the places beside the panel, keeping the picture filling the view where the places allow; a marker clicked under the panel is moved out from under it; full screen (Escape leaves) shows the choice again.
- **Fixes on the way**: a plant objective no longer counts the key to the place as an item to stash (Golden Swag listed "2 × Dorm room 303 key"); a key to hand over is pinned where it lies, not at its door.

## Live numbers (CI recording of 28 Nov 2026, replayed offline)

- 13 plans, 3 261 markers after merging twins; 1 499 guide pictures for 267 quests; pins for 88 quests (85 of 490 in PvP: 96 doors, 43 bosses, 20 keys, 19 extracts); `maps.json` is 0.60 MB (plans 0.29, pictures 0.28, pins 0.03).

## Deviations, trade-offs and risks

- Most quests have no pin: their objectives describe places in words ("the stash in the dorms") that no marker names. Their guide pictures still show, many of them maps with the place marked. The owner was offered to compute places from those "marked on map" pictures (registering them against the base map in GitHub Actions); nothing is started without their answer.
- Positions depend on the wiki's markers being placed and linked; a moved or renamed marker moves or drops a pin the next day.
- Screenshots in the sandbox use placeholders for the wiki's pictures (the fandom hosts are blocked there); the live site shows the real ones.
