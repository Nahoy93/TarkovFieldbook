import { describe, expect, it } from 'vitest';
import { STALE_DAYS, staleDays } from './freshness.ts';

describe('stale data', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  it('is stale when the wiki data is more than three days old', () => {
    expect(staleDays({ source: 'wiki', fetchedAt: '2026-12-14T04:20:00Z' }, now)).toBeNull();
    expect(staleDays({ source: 'wiki', fetchedAt: '2026-12-11T04:20:00Z' }, now)).toBeNull();
    expect(staleDays({ source: 'wiki', fetchedAt: '2026-12-10T04:20:00Z' }, now)).toBe(STALE_DAYS + 1);
    expect(staleDays({ source: 'wiki', fetchedAt: '2026-11-14T04:20:00Z' }, now)).toBe(30);
  });

  it('never calls the sample data stale', () => {
    expect(staleDays({ source: 'fixtures', fetchedAt: '2020-01-01T00:00:00Z' }, now)).toBeNull();
  });
});
