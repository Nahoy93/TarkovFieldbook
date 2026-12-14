// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { linkUrl, parseRoute, readLink } from './route.ts';

const ID = 'a'.repeat(22);
const TOKEN = 'b'.repeat(32);
const KEY = 'c-_'.repeat(14) + 'd';

describe('sync and friend links', () => {
  it('reads a whole link as the overview with the link to confirm, and a broken one as null', () => {
    expect(parseRoute(`#/sync/${ID}.${TOKEN}.${KEY}`)).toEqual({ page: 'overview', link: { kind: 'device', id: ID, token: TOKEN, key: KEY } });
    expect(parseRoute(`#/friend/${ID}.${KEY}`)).toEqual({ page: 'overview', link: { kind: 'friend', id: ID, key: KEY } });
    // A friend link with a token, a short key, or nothing at all.
    expect(parseRoute(`#/friend/${ID}.${TOKEN}.${KEY}`)).toEqual({ page: 'overview', link: null });
    expect(parseRoute(`#/sync/${ID}.${TOKEN}.abc`)).toEqual({ page: 'overview', link: null });
    expect(parseRoute('#/friend')).toEqual({ page: 'overview', link: null });
    expect(parseRoute('#/map/customs')).toEqual({ page: 'map', arg: 'customs' });
  });

  it('finds a link in a pasted address, and makes the address of one', () => {
    expect(readLink(`  https://nahoy93.github.io/TarkovFieldbook/#/friend/${ID}.${KEY}\n`)).toEqual({ kind: 'friend', id: ID, key: KEY });
    expect(readLink(`#/sync/${ID}.${TOKEN}.${KEY}`)).toMatchObject({ kind: 'device' });
    expect(readLink('hello')).toBeNull();
    const url = linkUrl({ kind: 'friend', id: ID, key: KEY });
    expect(url.endsWith(`#/friend/${ID}.${KEY}`)).toBe(true);
    expect(readLink(url)).toEqual({ kind: 'friend', id: ID, key: KEY });
  });
});
