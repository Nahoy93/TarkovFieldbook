import { describe, expect, it } from 'vitest';
import { categoryMembers, fetchPages, fetchWiki, fileKey, imageAddresses, resolveTitle } from './wiki.ts';
import { fileUrl, parseStoreText, storeGet } from './wiki-store.ts';

const TODAY = '2026-11-28';
const quiet = { pause: async () => {}, log: () => {}, today: TODAY };

const pages = parseStoreText(`
@page Debut
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|location =[[Customs]]
}}
==Objectives==
* Hand over 2 [[Salewa]]s
==Rewards==
* 1× [[Weapon case]]

@page Immunity
@categories Skills
{{Infobox skill}}

@page Immunity (quest)
@categories Quests
{{Infobox quest
|given by =[[Therapist]]
}}

@page Old Quest
@categories Historical content, Quests
{{Infobox quest
|given by =[[Prapor]]
}}
==Objectives==
* Hand over 1 [[Old item]]

@page Snowball
@categories Event content, Quests
{{Infobox quest
|given by =[[Santa]]
}}

@page Afterparty
@categories Event content, Quests
{{Infobox quest
|given by =[[Prapor]]
}}

@page Cast the Net
@categories Quests
{{Infobox quest
|given by =[[BTR Driver]]
}}
==Requirements==
* Must be playing in the [[Season 1|Seasonal mode]].

@page Season 1
@categories Seasons
'''Season 1''' started on August 3, 2026 and ends on December 7, 2026.
==Seasonal Quests==
* [[Cast the Net]]

@page Events
@categories Escape from Tarkov
==Winter Fun (20 November 2026)==
* Quest [[Snowball]] has been added.
==Party (1 October 2026)==
* Quest [[Afterparty]] has been added.

@page Customs
@categories Locations
{{Infobox location
|duration =35 minutes
}}
==Usable Keys==
{| class="wikitable"
!Icon
!Key Name
!Used in Quest
|-
![[File:Machinery-key-Icon.png|link=Machinery key]]
|[[Machinery key]]
!
|}

@page Private Sector
@categories Historical content, Locations
{{Infobox location
|duration =30 minutes
}}

@page Town
@categories Locations, Upcoming Features
{{Infobox location
|duration =???
}}

@page Hideout
@categories Hideout, Locations
{{Infobox location
}}
==Modules==
{| class="wikitable"
! colspan=4 | Generator
|-
!1
|
* 2 [[Spark plug]]
| 1 hour
|}

@page Map:Customs
{"categories":[{"id":"1","name":"Locked"}],"markers":[{"categoryId":"1"},{"categoryId":"1"}]}

@page Prapor
@categories Traders
{{Infobox character
|image =PraporFullRes.jpg
}}

@page Lightkeeper
@categories Traders
{{Infobox character
|image =LightkeeperInfobox.png
}}
The questline to obtain one starts with [[To the Light - Trust but Verify|To the Light]].

@page Trading
@categories Traders
Buying and selling.

@page Salewa
@redirect Salewa first aid kit

@page Salewa first aid kit
@categories Medkits
{{Infobox item
|icon =Salewa icon.png
}}

@page Weapon case
@categories Containers & cases
{{Infobox item
|image =Weapon case.png
}}

@page Machinery key
@categories Keys
{{Infobox key
|icon =Machinery-key-Icon.png
}}
`);

describe('fetchWiki', () => {
  it('reads the current quest pages, those of running events and seasons, and what they link to', async () => {
    const get = storeGet(pages);
    const wiki = await fetchWiki({ get, ...quiet });

    // "Immunity" is a skill page: the quest page is "Immunity (quest)". Quests of the past and of past
    // events are not read.
    expect([...wiki.quests.keys()].sort()).toEqual(['cast the net', 'debut', 'immunity (quest)', 'snowball']);
    expect(wiki.removed).toEqual(new Set(['old quest', 'private sector']));
    expect(wiki.events.map((e) => [e.name, e.active])).toEqual([
      ['Winter Fun', true],
      ['Party', false],
    ]);
    expect(wiki.seasons.map((s) => s.title)).toEqual(['Season 1']);
    // Locations with raids today: not the hideout, nor those of the past or still to come.
    expect(wiki.locations.map((l) => l.title)).toEqual(['Customs']);
    expect(wiki.interactiveMaps.get('customs')).toMatchObject({ width: 0, height: 0, counts: { Locked: 2 }, markers: [] });
    expect(wiki.hideout?.stations.map((s) => s.name)).toEqual(['Generator']);
    // "Trading" is in the category, but is no trader.
    expect(wiki.traders.map((t) => t.title)).toEqual(['Prapor', 'Lightkeeper']);
    expect(wiki.lightkeeperStart).toBe('To the Light - Trust but Verify');

    // Item pages of objectives, rewards, the hideout and the key tables ("Spark plug" has none);
    // "Salewa" leads to its page.
    expect([...wiki.items.keys()].sort()).toEqual(['machinery key', 'salewa first aid kit', 'weapon case']);
    expect(resolveTitle(wiki.aliases, 'Salewa')).toBe('salewa first aid kit');
    expect(get.seen.some((url) => /Afterparty|Old%20Quest|Old\+Quest/.test(url))).toBe(false);

    // The pictures the app shows: item icons (or their main picture) and the traders.
    expect([...wiki.images.keys()].sort()).toEqual(
      ['lightkeeperinfobox.png', 'machinery-key-icon.png', 'praporfullres.jpg', 'salewa icon.png', 'weapon case.png'].sort(),
    );
    expect(wiki.images.get(fileKey('Salewa icon.png'))).toBe(fileUrl('Salewa icon.png'));
  });

  it('fails when the quest category cannot be read', async () => {
    await expect(fetchWiki({ get: storeGet({ pages: [] }), ...quiet })).rejects.toThrow('Category:Quests is empty');
  });
});

describe('the API helpers', () => {
  it('follow redirects and the continuation of page requests', async () => {
    const aliases = new Map<string, string>();
    const store = storeGet(pages);
    let calls = 0;
    const get = async (url: string) => {
      calls++;
      const response = (await store(url)) as { query: { pages: { categories?: unknown[] }[] } };
      if (calls === 1) {
        // The first answer stops in the middle of the categories.
        for (const page of response.query.pages) page.categories = page.categories?.slice(0, 1);
        return { ...response, continue: { clcontinue: '1|x', continue: '||' } };
      }
      return response;
    };
    const read = await fetchPages(get, ['Salewa', 'Old Quest'], aliases);
    expect(calls).toBe(2);
    expect(aliases.get('salewa')).toBe('salewa first aid kit');
    expect(read.get('old quest')?.categories).toEqual(['Historical content', 'Quests']);
    expect(read.get('salewa first aid kit')?.text).toContain('Infobox item');
  });

  it('follow the continuation of category lists', async () => {
    const answers = [
      { query: { categorymembers: [{ title: 'A' }, { title: 'B' }] }, continue: { cmcontinue: 'page|C', continue: '-||' } },
      { query: { categorymembers: [{ title: 'C' }] } },
    ];
    const seen: string[] = [];
    const titles = await categoryMembers(async (url) => {
      seen.push(url);
      return answers[seen.length - 1];
    }, 'Category:Quests');
    expect(titles).toEqual(['A', 'B', 'C']);
    expect(new URL(seen[1]).searchParams.get('cmcontinue')).toBe('page|C');
  });

  it('find the addresses of pictures through normalized names and redirects, and leave out missing files', async () => {
    const seen: string[] = [];
    const get = async (url: string) => {
      seen.push(url);
      const titles = (new URL(url).searchParams.get('titles') ?? '').split('|');
      return {
        query: {
          normalized: [{ from: 'File:salewa_icon.png', to: 'File:Salewa icon.png' }],
          redirects: [{ from: 'File:Old name.png', to: 'File:New name.png' }],
          pages: [
            { title: 'File:Salewa icon.png', imageinfo: [{ url: 'https://img/salewa.png' }] },
            { title: 'File:New name.png', imageinfo: [{ url: 'https://img/new.png' }] },
            { title: 'File:Gone.png', missing: true },
            ...titles.filter((t) => /^File:Extra \d+/.test(t)).map((t) => ({ title: t, imageinfo: [{ url: `https://img/${t}` }] })),
          ],
        },
      };
    };
    const extra = Array.from({ length: 60 }, (_, i) => `Extra ${i}.png`);
    const urls = await imageAddresses(get, ['salewa_icon.png', 'Old name.png', 'Gone.png', ...extra]);
    expect(urls.get(fileKey('salewa_icon.png'))).toBe('https://img/salewa.png');
    expect(urls.get(fileKey('Old name.png'))).toBe('https://img/new.png');
    expect(urls.has(fileKey('Gone.png'))).toBe(false);
    expect(urls.size).toBe(62);
    // 50 files per request.
    expect(seen).toHaveLength(2);
  });
});
