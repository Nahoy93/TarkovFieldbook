import { describe, expect, it } from 'vitest';
import { gameIdTable } from './gameIds.ts';

describe('gameIdTable', () => {
  it('reads the game ids of game-ids.json', () => {
    expect(gameIdTable({ fetchedAt: 'x', source: 'tarkov.dev', tasks: { '5936d90786f7742b1420ba5b': 'debut' } })).toEqual({
      '5936d90786f7742b1420ba5b': 'debut',
    });
  });

  it('leaves out entries that are not a game id and a wiki id', () => {
    expect(
      gameIdTable({ tasks: { '5936d90786f7742b1420ba5b': 'debut', 'not-an-id': 'x', '5936da9e86f7742d65037edf': 'Not An Id', '59674cd986f7744ab26e32f2': 3 } }),
    ).toEqual({ '5936d90786f7742b1420ba5b': 'debut' });
  });

  it('gives nothing for anything else, such as a snapshot', () => {
    expect(gameIdTable({ meta: {}, tasks: [{ id: 'debut' }] })).toBeUndefined();
    expect(gameIdTable({ tasks: {} })).toBeUndefined();
    expect(gameIdTable(null)).toBeUndefined();
  });
});
