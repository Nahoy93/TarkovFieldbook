import { describe, expect, it } from 'vitest';
import type { GameData, GameMode, Task } from '../../src/data/types.ts';
import { item, makeLevel, makeStation, makeTask } from '../../src/domain/testing.ts';
import { WIKI_BASE, applyWiki, fetchPages, fetchWiki, wikiTitles, withoutWiki } from './wiki.ts';
import { parseStoreText, storeGet } from './wiki-store.ts';

const TODAY = '2026-11-28';
const link = (title: string) => `${WIKI_BASE}/wiki/${title.replace(/ /g, '_')}`;
const quiet = { pause: async () => {}, log: () => {}, today: TODAY };

const pages = parseStoreText(`
@page Debut
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|location =[[Customs]]
|LL requirement =1
}}
==Requirements==
* Must be level 3 to start this quest.

@page Checking
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|location =[[Customs]]
|LL requirement =2
|LL quests =2
|previous =[[Debut]]
}}

@page Gunsmith
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|LL requirement =2
|LL quests =3
}}
{{Seasonal change|the weapon does not need to be found in raid.}}

@page Old Quest
@categories Historical content, Quests
{{Historical content}}
{{Infobox quest
|given by =[[Prapor]]
}}

@page After Old Quest
@categories Quests
{{Infobox quest
|given by =[[Prapor]]
|previous =[[Old Quest]]
}}

@page Hold the Lead
@categories Quests
{{Seasonal change|this quest cannot be obtained.}}
{{Infobox quest
|given by =[[Mechanic]]
}}

@page Against the Conscience
@categories Quests
{{Infobox quest
|given by =[[Mechanic]]
|previous =[[Hold the Lead]]<br/>[[Debut]]
}}
{{Seasonal change|this quest follows directly after [[Debut]] without completing [[Hold the Lead]].}}

@page Immunity
@categories Skills
{{Infobox skill}}

@page Immunity (quest)
@categories Quests
{{Infobox quest
|given by =[[Mechanic]]
|PMC level =20
}}

@page Former Name
@redirect Debut

@page Snowball
@categories Event content, Quests
{{Infobox quest
|given by =[[Santa]]
|location =[[Customs]]
|previous =[[Debut]]<br/>[[Lost Quest]]
}}
==Objectives==
* Throw a snowball on [[Customs]]
==Rewards==
* +1,000 [[EXP]]
* [[Prapor]] Rep +0.01
* 2× [[Salewa first aid kit]]
* A festive hat

@page Night Watch
@categories Event content, Quests
{{Infobox quest
|given by =[[Mechanic]]
}}
==Requirements==
* Must be playing in the [[Season 1|Seasonal mode]].

@page Cast the Net
@categories Quests
{{Infobox quest
|given by =[[BTR Driver]]
|previous =[[Snowball]]<br/>or<br/>[[Debut]]
}}
==Requirements==
* Must be playing in the [[Season 1|Seasonal mode]].
* Reach 0.2 reputation with [[Prapor]].

@page Afterparty
@categories Event content, Quests
{{Infobox quest
|given by =[[Prapor]]
}}

@page Season 1
@categories Seasons
'''Season 1''' started on August 3, 2026 and ends on December 7, 2026.
==Seasonal Quests==
* [[Cast the Net]]

@page Events
@categories Escape from Tarkov
==Winter Fun (20 November 2026)==
* Snow on [[Customs]].
* Quest [[Snowball]] has been added.
==Black Division (21 November 2026)==
Only available in the [[Game modes|Seasonal PvP game mode]].
* Quest [[Night Watch]] has been added.
{|
| This section describes past events.
|}
==Party (1 October 2026)==
* Quest [[Afterparty]] has been added.

@page Customs
@categories Locations
{{Seasonal change|[[Black Division]] operatives roam through the map.}}
{{Infobox location
|duration =40 minutes
}}

@page Hideout
@categories Hideout
==Modules==
{{Seasonal change|no items required for module upgrades need to be found in raid.}}
{| class="wikitable"
! colspan=4 | Generator
|-
!1
|
* 2 [[Spark plug]] found [[Found in raid|in raid]]
| 1 hour
|}
`);

const gated = (variableId: string, value: number) => [{ type: 'globalVariable', variableId, compare: '>=', value, traderIds: [] }];

const tasks = (): Task[] => [
  makeTask('debut', { name: 'Debut', mapId: 'customs', wiki: link('Debut') }),
  makeTask('checking', { name: 'Checking', mapId: 'customs', wiki: link('Checking'), requires: [{ taskId: 'debut', status: ['complete'] }], progress: gated('v1', 2) }),
  makeTask('gunsmith', { name: 'Gunsmith', wiki: link('Gunsmith'), progress: gated('v1', 3) }),
  makeTask('old', { name: 'Old Quest', wiki: link('Old Quest') }),
  makeTask('after-old', { name: 'After Old Quest', wiki: link('After Old Quest'), requires: [{ taskId: 'old', status: ['complete'] }] }),
  makeTask('hold', { name: 'Hold the Lead', traderId: 'mechanic', wiki: link('Hold the Lead') }),
  makeTask('conscience', {
    name: 'Against the Conscience',
    traderId: 'mechanic',
    wiki: link('Against the Conscience'),
    requires: [
      { taskId: 'hold', status: ['complete'] },
      { taskId: 'debut', status: ['complete'] },
    ],
  }),
  makeTask('immunity', { name: 'Immunity', traderId: 'mechanic', minLevel: 20, wiki: link('Immunity') }),
  makeTask('unknown', { name: 'Not On The Wiki', wiki: link('Not On The Wiki') }),
];

const snapshot = (mode: GameMode): GameData => ({
  meta: { mode, fetchedAt: '2026-11-28T04:00:00Z', source: 'tarkov.dev', lang: 'en', counts: { tasks: 9, traders: 2, stations: 1, maps: 1 }, parts: { tasks: 'ok' } },
  tasks: tasks(),
  traders: [
    { id: 'prapor', name: 'Prapor', levels: [] },
    { id: 'mechanic', name: 'Mechanic', levels: [] },
  ],
  hideout: [makeStation('generator', [makeLevel(1, { constructionTime: 3600, items: [{ item: item('spark', 'Spark plug'), count: 2, foundInRaid: true }] })])].map((s) => ({ ...s, name: 'Generator' })),
  maps: [{ id: 'customs', name: 'Customs', wiki: link('Customs'), raidDuration: 40, accessKeys: [], bosses: [], extracts: [], transits: [], locks: [], switches: [], hazards: [], btrStops: [], stashes: [] }],
});

const bundle = (data = snapshot('pvp')) => {
  const { quests, locations } = wikiTitles(data);
  return fetchWiki(quests, locations, { get: storeGet(pages), ...quiet });
};

describe('fetchWiki', () => {
  it('reads the quest category, the fixed pages and the quest pages it needs', async () => {
    const get = storeGet(pages);
    const { quests, locations } = wikiTitles(snapshot('pvp'));
    expect(locations).toEqual(['Customs']);
    const wiki = await fetchWiki(quests, locations, { get, ...quiet });

    // "Immunity" is a skill page: the quest page is "Immunity (quest)". Past events' quests are not read.
    expect([...wiki.quests.keys()].sort()).toEqual([
      'after old quest',
      'against the conscience',
      'cast the net',
      'checking',
      'debut',
      'gunsmith',
      'hold the lead',
      'immunity (quest)',
      'night watch',
      'old quest',
      'snowball',
    ]);
    expect(wiki.aliases.get('immunity')).toBe('immunity (quest)');
    expect(wiki.events.map((e) => [e.name, e.active])).toEqual([
      ['Winter Fun', true],
      ['Black Division', true],
      ['Party', false],
    ]);
    expect(wiki.seasons.map((s) => s.title)).toEqual(['Season 1']);
    expect([...wiki.locations.keys()]).toEqual(['customs']);
    expect(wiki.hideout?.seasonalNoFoundInRaid).toBe(true);
    expect(get.seen.some((url) => url.includes('Afterparty'))).toBe(false);
  });

  it('follows redirects and the API continuation', async () => {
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
    const read = await fetchPages(get, ['Former Name', 'Old Quest'], aliases);
    expect(calls).toBe(2);
    expect(aliases.get('former name')).toBe('debut');
    expect(read.get('old quest')?.categories).toEqual(['Historical content', 'Quests']);
    expect(read.get('debut')?.text).toContain('Infobox quest');
  });

  it('fails when the quest category cannot be read', async () => {
    const empty = storeGet({ pages: [] });
    await expect(fetchWiki([], [], { get: empty, ...quiet })).rejects.toThrow('Category:Quests is empty');
  });
});

describe('applyWiki', () => {
  it('leaves out removed quests and lists where the sources disagree (PvP)', async () => {
    const data = snapshot('pvp');
    const before = structuredClone(data);
    const out = applyWiki(data, await bundle(data), TODAY);
    expect(data).toEqual(before);

    const ids = out.tasks.map((t) => t.id);
    expect(ids).not.toContain('old');
    expect(out.tasks.find((t) => t.id === 'after-old')?.requires).toEqual([]);
    expect(out.wiki).toMatchObject({ matched: 7, unmatched: ['Not On The Wiki'], removed: ['Old Quest'], maps: [], hideout: [] });
    expect(out.wiki?.notInSeason).toBeUndefined();

    // Both gated quests name Prapor's LL2 tier, so the counter counts completed LL2 quests of Prapor.
    expect(out.tasks.find((t) => t.id === 'checking')?.progress[0].tier).toEqual({ traderId: 'prapor', level: 2 });
    expect(out.tasks.find((t) => t.id === 'gunsmith')?.tier).toBe(2);

    const debut = out.tasks.find((t) => t.id === 'debut');
    expect(debut?.diffs).toEqual([{ field: 'level', wiki: '3', tarkovDev: '1' }]);
    // Seasonal changes only matter in the seasonal mode.
    expect(out.tasks.find((t) => t.id === 'gunsmith')?.notes).toBeUndefined();
    expect(out.tasks.find((t) => t.id === 'immunity')?.diffs).toBeUndefined();

    // Of the running events, PvP gets the one that is not seasonal only, with its quest from the wiki.
    expect(out.events).toEqual([
      {
        id: 'winter-fun',
        name: 'Winter Fun',
        kind: 'event',
        start: '2026-11-20',
        wiki: `${WIKI_BASE}/wiki/Events#Winter_Fun_(20_November_2026)`,
        taskIds: ['wiki-snowball'],
        seasonalOnly: false,
        changes: ['Snow on Customs.'],
      },
    ]);
    const snowball = out.tasks.find((t) => t.id === 'wiki-snowball');
    expect(snowball).toMatchObject({
      name: 'Snowball',
      traderId: 'wiki-santa',
      mapId: 'customs',
      source: 'wiki',
      requires: [{ taskId: 'debut', status: ['complete'] }],
      notes: [{ kind: 'previous', text: 'Lost Quest' }],
      objectives: [{ id: 'wiki-snowball-1', type: 'wiki', description: 'Throw a snowball on Customs', optional: false, mapIds: ['customs'] }],
      rewards: {
        xp: 1000,
        standing: [{ traderId: 'prapor', value: 0.01 }],
        items: [{ item: { id: 'wiki-salewa-first-aid-kit', name: 'Salewa first aid kit' }, count: 2 }],
        other: ['A festive hat'],
      },
    });
    expect(out.traders.map((t) => t.id)).toEqual(['prapor', 'mechanic', 'wiki-santa']);
    expect(out.meta.counts).toMatchObject({ tasks: 9, traders: 3 });
    expect(out.meta.parts.wiki).toBe('ok, 7 quests matched, 1 removed, 1 added, 1 events');
    expect(out.hideout[0].levels[0].items[0].foundInRaid).toBe(true);
  });

  it('builds the seasonal mode: its events, the season, its quests and its rules', async () => {
    const out = applyWiki(snapshot('seasonal'), await bundle(snapshot('seasonal')), TODAY);

    expect(out.wiki?.notInSeason).toEqual(['Hold the Lead']);
    // "follows directly after Debut without completing Hold the Lead"
    expect(out.tasks.find((t) => t.id === 'conscience')?.requires).toEqual([{ taskId: 'debut', status: ['complete'] }]);
    expect(out.tasks.find((t) => t.id === 'conscience')?.diffs).toBeUndefined();
    expect(out.tasks.find((t) => t.id === 'gunsmith')?.notes).toEqual([{ kind: 'seasonalChange', text: 'the weapon does not need to be found in raid.' }]);

    expect(out.events?.map((e) => [e.kind, e.name, e.taskIds, e.seasonalOnly])).toEqual([
      ['event', 'Winter Fun', ['wiki-snowball'], false],
      ['event', 'Black Division', ['wiki-night-watch'], true],
      ['season', 'Season 1', ['wiki-cast-the-net'], true],
    ]);
    expect(out.events?.[2]).toMatchObject({ start: '2026-08-03', end: '2026-12-07', wiki: `${WIKI_BASE}/wiki/Season_1` });
    expect(out.tasks.find((t) => t.id === 'wiki-cast-the-net')).toMatchObject({
      traderId: 'wiki-btr-driver',
      requires: [],
      traderRequirements: [{ traderId: 'prapor', type: 'reputation', compare: '>=', value: 0.2 }],
    });
    // Both quests are in the seasonal snapshot (Snowball from the wiki), so the app can check them.
    expect(out.tasks.find((t) => t.id === 'wiki-cast-the-net')?.notes).toEqual([
      { kind: 'previousAny', text: 'Snowball, Debut', quests: ['Snowball', 'Debut'], taskIds: ['wiki-snowball', 'debut'] },
    ]);

    expect(out.hideout[0].levels[0].items[0].foundInRaid).toBe(false);
    expect(out.maps[0].notes).toEqual([{ kind: 'seasonalChange', text: 'Black Division operatives roam through the map.' }]);
  });

  it('leaves seasonal quests out of the other modes', async () => {
    const data = snapshot('pve');
    data.tasks.push(makeTask('watch', { name: 'Night Watch', traderId: 'mechanic', wiki: link('Night Watch') }));
    const out = applyWiki(data, await bundle(data), TODAY);
    expect(out.tasks.map((t) => t.id)).not.toContain('watch');
    expect(out.events?.map((e) => e.name)).toEqual(['Winter Fun']);
  });

  it('marks a snapshot the wiki could not be read for', () => {
    const data = snapshot('pvp');
    expect(withoutWiki(data, 'HTTP 503').meta.parts).toEqual({ tasks: 'ok', wiki: 'failed: HTTP 503' });
    expect(withoutWiki(data, 'HTTP 503').tasks).toBe(data.tasks);
  });
});

describe('wiki store', () => {
  it('reads pages written one after another, and answers like the API', async () => {
    const store = parseStoreText('@page A\n@categories Quests, Event content\ntext of A\n@page B\n@redirect A\n@page C\nno categories');
    expect(store).toEqual({
      pages: [
        { title: 'A', text: 'text of A', categories: ['Quests', 'Event content'] },
        { title: 'C', text: 'no categories', categories: [] },
      ],
      redirects: [{ from: 'B', to: 'A' }],
    });
    const get = storeGet(store);
    expect(await get(`${WIKI_BASE}/api.php?action=query&list=categorymembers&cmtitle=Category%3AQuests`)).toEqual({
      batchcomplete: true,
      query: { categorymembers: [{ ns: 0, title: 'A' }] },
    });
    expect(await get(`${WIKI_BASE}/api.php?action=query&prop=revisions%7Ccategories&titles=B%7CMissing`)).toMatchObject({
      query: { redirects: [{ from: 'B', to: 'A' }], pages: [{ title: 'A' }, { title: 'Missing', missing: true }] },
    });
    await expect(get(`${WIKI_BASE}/api.php?action=parse`)).rejects.toThrow('unexpected wiki request');
  });
});
