import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../data/types.ts';
import { daysLeft, eventsByTask, localDay, runningEvents } from './events.ts';

const event = (id: string, taskIds: string[], end?: string): GameEvent => ({
  id,
  name: id,
  kind: end ? 'season' : 'event',
  start: '2026-08-03',
  ...(end ? { end } : {}),
  wiki: `https://example.invalid/${id}`,
  taskIds,
  seasonalOnly: false,
});

describe('events', () => {
  it('formats the local date like the event dates', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('drops events that ended after the snapshot was made', () => {
    const events = [event('open', []), event('season', [], '2026-12-07')];
    expect(runningEvents(events, '2026-12-07').map((e) => e.id)).toEqual(['open', 'season']);
    expect(runningEvents(events, '2026-12-08').map((e) => e.id)).toEqual(['open']);
  });

  it('counts the days left, 0 on the last day', () => {
    expect(daysLeft('2026-12-07', '2026-11-28')).toBe(9);
    expect(daysLeft('2026-12-07', '2026-12-07')).toBe(0);
    // Across the change from summer to winter time.
    expect(daysLeft('2026-11-01', '2026-10-24')).toBe(8);
  });

  it('lists the events of each quest', () => {
    const a = event('a', ['q1', 'q2']);
    const b = event('b', ['q2']);
    const byTask = eventsByTask([a, b]);
    expect(byTask.get('q1')).toEqual([a]);
    expect(byTask.get('q2')).toEqual([a, b]);
    expect(byTask.has('q3')).toBe(false);
  });
});
