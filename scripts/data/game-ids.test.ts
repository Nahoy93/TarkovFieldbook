import { describe, expect, it } from 'vitest';
import { FIXTURE_GAME_TASKS, fixtureGameIds } from './fixtures.ts';
import {
  GAME_ID_QUERY,
  GRAPHQL_URL,
  JSON_BASE,
  buildGameIds,
  dictionaryOf,
  fetchGameTasks,
  gameTasks,
  linkTitle,
  matchGameTasks,
  mergeGameIds,
  questIdOf,
  withoutGameId,
  type GameIdRun,
} from './game-ids.ts';
import { HttpError } from './http.ts';
import type { WikiBundle } from './wiki.ts';
import { gameIdTable } from '../../src/data/gameIds.ts';

const A = 'a00000000000000000000001';
const B = 'b00000000000000000000002';
const C = 'c00000000000000000000003';
const link = (title: string) => `https://escapefromtarkov.fandom.com/wiki/${title}`;

/** Just what the matching reads of the wiki: quest pages by title key, and redirects. */
const wiki = {
  quests: new Map([
    ['immunity (quest)', { title: 'Immunity (quest)' }],
    ['make amends - security', { title: 'Make Amends - Security' }],
    ['pay the fare!', { title: 'Pay the Fare!' }],
  ]),
  aliases: new Map([['immunity', 'immunity (quest)']]),
} as unknown as WikiBundle;
const ids = new Set(['immunity', 'make-amends-security', 'pay-the-fare', 'debut']);

describe('reading tarkov.dev', () => {
  it('reads tasks from a list or from an object keyed by id, and translates keys', () => {
    expect(gameTasks([{ id: A, name: 'Debut', wikiLink: link('Debut') }, { id: 'not-an-id', name: 'X' }, null])).toEqual([
      { id: A, name: 'Debut', wikiLink: link('Debut') },
    ]);
    const dictionary = new Map([[`${B} name`, 'Pay the Fare!']]);
    expect(gameTasks({ [B]: { name: `${B} name` } }, (s) => dictionary.get(s) ?? s)).toEqual([{ id: B, name: 'Pay the Fare!' }]);
    expect(gameTasks('nothing')).toEqual([]);
  });

  it('flattens a language file', () => {
    expect([...dictionaryOf({ a: 'A', section: { b: 'B', deeper: { c: 'C' } }, n: 1 })]).toEqual([
      ['a', 'A'],
      ['b', 'B'],
      ['c', 'C'],
    ]);
  });

  it('asks the GraphQL API for both game modes first', async () => {
    const posts: unknown[] = [];
    const result = await fetchGameTasks({
      post: async (url, body) => {
        posts.push([url, body]);
        return { data: { regular: [{ id: A, name: 'Debut' }], pve: [{ id: A, name: 'Debut' }, { id: B, name: 'Pay the Fare!' }] } };
      },
      get: async () => {
        throw new Error('not asked');
      },
    });
    expect(posts).toEqual([[GRAPHQL_URL, { query: GAME_ID_QUERY }]]);
    expect(result).toEqual({ from: GRAPHQL_URL, tasks: [{ id: A, name: 'Debut' }, { id: B, name: 'Pay the Fare!' }] });
  });

  it('reads the static files when the API is down, with .json when a file is not found', async () => {
    const asked: string[] = [];
    const files: Record<string, unknown> = {
      [`${JSON_BASE}/regular/tasks.json`]: { data: { tasks: [{ id: A, name: `${A} name`, wikiLink: link('Debut') }] } },
      [`${JSON_BASE}/regular/tasks_en.json`]: { [`${A} name`]: 'Debut' },
      [`${JSON_BASE}/pve/tasks.json`]: { data: { tasks: { [B]: { name: `${B} name` } } } },
      [`${JSON_BASE}/pve/tasks_en.json`]: { [`${B} name`]: 'Pay the Fare!' },
    };
    const result = await fetchGameTasks({
      post: async () => ({ errors: [{ message: 'GraphQL server unavailable' }] }),
      get: async (url) => {
        asked.push(url);
        if (!(url in files)) throw new HttpError(404, `HTTP 404 for ${url}`);
        return files[url];
      },
    });
    expect(result).toEqual({
      from: JSON_BASE,
      tasks: [
        { id: A, name: 'Debut', wikiLink: link('Debut') },
        { id: B, name: 'Pay the Fare!' },
      ],
    });
    expect(asked[0]).toBe(`${JSON_BASE}/regular/tasks`);
  });

  it('fails with both reasons when neither way gives tasks', async () => {
    await expect(
      fetchGameTasks({
        post: async () => ({ errors: [{ message: 'GraphQL server unavailable' }] }),
        get: async (url) => {
          throw new Error(`HTTP 503 for ${url}`);
        },
      }),
    ).rejects.toThrow(`${GRAPHQL_URL}: GraphQL server unavailable; HTTP 503 for ${JSON_BASE}/regular/tasks`);
  });
});

describe('matching game ids with the wiki', () => {
  it('reads the page title of a wiki link', () => {
    expect(linkTitle(link('Make_Amends_-_Security'))).toBe('Make Amends - Security');
    expect(linkTitle(link('Pay_the_Fare%21#Objectives'))).toBe('Pay the Fare!');
    expect(linkTitle('https://tarkov.dev/task/debut')).toBeUndefined();
  });

  it('finds the quest by its wiki link, through redirects, else by its name', () => {
    const idOf = questIdOf(wiki, ids);
    expect(idOf('Immunity')).toBe('immunity');
    expect(idOf('Make Amends - Security')).toBe('make-amends-security');
    // No page, but the same name: the ids are slugs of page titles.
    expect(idOf('Debut')).toBe('debut');
    expect(idOf('Gone Quest')).toBeUndefined();

    const tasks = [
      { id: A, name: 'Immunity', wikiLink: link('Immunity') },
      { id: B, name: 'Pay the Fare!', wikiLink: link('Pay_the_Fare_(old)') },
      { id: C, name: 'Gone Quest', wikiLink: link('Gone_Quest') },
    ];
    expect(matchGameTasks(tasks, idOf)).toEqual({ ids: { [A]: 'immunity', [B]: 'pay-the-fare' }, unmatched: [tasks[2]] });
  });

  it('keeps the table from before where both name a quest, and takes the new one for a renamed quest', () => {
    const base = { [B]: 'debut', [C]: 'old-name' };
    expect(mergeGameIds(base, { [A]: 'immunity', [B]: 'immunity', [C]: 'pay-the-fare' }, ids)).toEqual({
      tasks: { [A]: 'immunity', [B]: 'debut', [C]: 'pay-the-fare' },
      conflicts: [`${B}: debut, not immunity`],
    });
  });

  it('lists the quests that no game id leads to, once', () => {
    const quests = [
      { id: 'debut', name: 'Debut' },
      { id: 'immunity', name: 'Immunity' },
      { id: 'immunity', name: 'Immunity' },
    ];
    expect(withoutGameId(quests, { [A]: 'debut' })).toEqual([{ id: 'immunity', name: 'Immunity' }]);
  });
});

describe('the game id table', () => {
  const quests = [...ids].map((id) => ({ id, name: id }));
  const run = (over: Partial<GameIdRun>) => {
    const lines: string[] = [];
    const warnings: string[] = [];
    const done = buildGameIds({
      quests,
      table: { [A]: 'debut' },
      wiki,
      fetchedAt: '2026-12-14T04:17:00.000Z',
      log: (line) => lines.push(line),
      warn: (title, text) => warnings.push(`${title}: ${text}`),
      ...over,
    });
    return { done, lines, warnings };
  };

  it('adds what tarkov.dev gives to the table', async () => {
    const { done, lines, warnings } = run({
      readers: {
        post: async () => ({ data: { regular: [{ id: B, name: 'Immunity', wikiLink: link('Immunity') }, { id: C, name: 'Arena quest' }] } }),
        get: async () => ({}),
      },
      published: { ['d00000000000000000000004']: 'pay-the-fare', ['e00000000000000000000005']: 'removed-quest' },
    });
    const { ids: table, missing } = await done;
    // What was published before stays, unless its quest is gone.
    expect(table).toEqual({
      fetchedAt: '2026-12-14T04:17:00.000Z',
      source: 'tarkov.dev',
      tasks: { [A]: 'debut', [B]: 'immunity', ['d00000000000000000000004']: 'pay-the-fare' },
    });
    expect(missing).toEqual([{ id: 'make-amends-security', name: 'make-amends-security' }]);
    expect(lines).toEqual([`  tarkov.dev (${GRAPHQL_URL}): 2 quest ids, 1 for quests of the snapshots`, '  1 not on the wiki or not in the game now: Arena quest']);
    expect(warnings).toEqual([]);
  });

  it('keeps the published ids when tarkov.dev cannot be read, and warns', async () => {
    const down = async () => {
      throw new Error('HTTP 503');
    };
    const { done, warnings } = run({ readers: { post: down, get: down }, published: { [B]: 'immunity' } });
    expect((await done).ids).toMatchObject({ source: 'published', tasks: { [A]: 'debut', [B]: 'immunity' } });
    expect(warnings).toEqual(['tarkov.dev could not be read: HTTP 503; HTTP 503. The game ids from before are kept.']);
  });

  it('makes the sample table from the id table and made-up ids', async () => {
    const table = await fixtureGameIds('2026-11-28', { '5936d90786f7742b1420ba5b': 'debut' });
    expect(table.source).toBe('fixtures');
    expect(table.tasks).toEqual({ '5936d90786f7742b1420ba5b': 'debut', [FIXTURE_GAME_TASKS[0].id]: 'checking', [FIXTURE_GAME_TASKS[1].id]: 'bp-depot' });
    // The app reads it back.
    expect(gameIdTable(JSON.parse(JSON.stringify(table)))).toEqual(table.tasks);
  });
});
