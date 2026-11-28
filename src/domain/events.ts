import type { GameEvent } from '../data/types.ts';

/** Today's date in the player's time zone, as YYYY-MM-DD like the event dates. */
export function localDay(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Events that still run on `today`. The snapshot only lists running events, but it can be a day or two old. */
export function runningEvents(events: GameEvent[], today: string): GameEvent[] {
  return events.filter((event) => !event.end || event.end >= today);
}

/** Whole days left of an event whose last day is `end`: 0 on the last day. */
export function daysLeft(end: string, today: string): number {
  return Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000);
}

/** The events each quest belongs to, by quest id. */
export function eventsByTask(events: GameEvent[]): Map<string, GameEvent[]> {
  const byTask = new Map<string, GameEvent[]>();
  for (const event of events) {
    for (const id of event.taskIds) byTask.set(id, [...(byTask.get(id) ?? []), event]);
  }
  return byTask;
}
