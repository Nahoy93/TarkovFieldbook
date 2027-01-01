/**
 * A sample for tests of the maps made by hand: a location the sample wiki has no interactive map of,
 * with a picture under "Maps", a quest there whose guide shows that picture and names a room, and a
 * map made by hand for it. Not real game data.
 */
import wikiPages from '../../fixtures/wiki/pages.ts';
import type { HandMaps } from './hand-maps.ts';
import { parseStoreText, storeGet } from './wiki-store.ts';
import { fetchWiki, fileKey, type WikiBundle } from './wiki.ts';

export const BUNKER_TODAY = '2026-12-28';

/** The pages: the location and its quest. */
export const BUNKER = String.raw`
@page Bunker
@categories Locations
{{Infobox location
|enemies            =[[Scavs]]
|players            =4-8
|duration           =45 minutes
}}
==Extractions==
{| class="wikitable sortable stickyheader" style="text-align: center;"
!Extraction
!Name
!Faction
|-
![[File:Bunker Hatch.png|240px]]
! style="text-align: left;" |Hatch
|All
|}

==Maps==
===Ingame Map===
[[File:Bunker Ingame Map.png|800px|link={{filepath:Bunker Ingame Map.png}}]]

@page Server Hunt
@categories Quests
{{Infobox quest
|given by        =[[Prapor]]
|location        =[[Bunker]]
|previous        =
}}
==Objectives==
* Find the server on [[Bunker]]
* Search the lobby on [[Bunker]]
* Hand over the server

==Guide==
<li style="display: inline-block;"><gallery widths="300" heights="169" mode="packed">
File:Bunker Ingame Map.png|The map of the floor
File:Bunker Server Room.png|Inside the server room (P1) on the floor
</gallery></li>
`;

/** The upload of the map picture that the map was made for. */
export const STAMP = '20261226211740';

/** The sample wiki with the bunker, its map picture uploaded at `stamp` (the sample wiki's addresses carry no stamp). */
export async function bunkerWiki(stamp = STAMP, pages = BUNKER): Promise<WikiBundle> {
  const wiki = await fetchWiki({ get: storeGet(parseStoreText(`${wikiPages}\n${pages}`)), pause: async () => {}, today: BUNKER_TODAY });
  const key = fileKey('Bunker Ingame Map.png');
  const url = wiki.images.get(key);
  if (url) wiki.images.set(key, `${url}?cb=${stamp}`);
  return wiki;
}

/** The map made by hand for the bunker, with two places of its quest. */
export const HAND: HandMaps = {
  bunker: {
    made: '2027-01-01',
    picture: 'Bunker Ingame Map.png',
    uploaded: STAMP,
    width: 2048,
    height: 1024,
    note: 'The picture shows the laboratory floor only.',
    quests: {
      'server-hunt': [
        { x: 797, y: 1081, r: 50, title: 'Server Room (P1)', objectives: ['Find the server on Bunker'], picture: 'Bunker Server Room.png', why: 'The guide: inside the server room (P1).' },
        { x: 1001, y: 837, r: 55, title: 'Lobby (G1)', objectives: ['Search the lobby on Bunker'], why: 'The guide: the lobby is G1.' },
      ],
    },
  },
};
