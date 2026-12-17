import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Followed } from './logs.ts';
import { freshRaid, logMillis, NO_RAID, QUEUE_LONGEST, RAID_LONGEST, raidAfter, raidMap, resetRaid, tellRaid, useRaid, type Raid } from './raid.ts';

const at = (time: string) => `2026-12-17 ${time}`;
const ms = (time: string) => logMillis(at(time));
const step = (time: string, name: Extract<Followed, { type: 'raid' }>['step'], more: Partial<Extract<Followed, { type: 'raid' }>> = {}): Followed => ({ type: 'raid', at: at(time), step: name, ...more });
const run = (lines: Followed[], from: Raid = NO_RAID, starts = new Map<string, number>()) => lines.reduce((raid, line) => raidAfter(raid, line, 'pvp', starts), from);

afterEach(() => {
  resetRaid();
  vi.useRealTimers();
});

describe('the times in the game’s logs', () => {
  it('are the computer’s own time, to the millisecond', () => {
    expect(logMillis('2026-12-17 18:03:22.123')).toBe(new Date(2026, 11, 17, 18, 3, 22, 123).getTime());
    expect(logMillis('2026-01-02 09:05:07')).toBe(new Date(2026, 0, 2, 9, 5, 7).getTime());
  });

  it('are now, when a line has none', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 20, 0));
    expect(logMillis('soon')).toBe(Date.now());
  });
});

describe('the raid, as the log tells it', () => {
  const whole = [
    step('18:10:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }),
    step('18:10:20.000', 'matching'),
    step('18:11:30.000', 'found', { location: 'Woods', online: true, raidId: 'ABC123' }),
    step('18:11:50.000', 'countdown'),
    step('18:12:00.000', 'started'),
  ];

  it('goes from a loading map through the queue and the countdown into the raid', () => {
    const phases = whole.map((_, i) => run(whole.slice(0, i + 1)));
    expect(phases.map((r) => r.phase)).toEqual(['loading', 'matching', 'found', 'countdown', 'raid']);
    expect(phases[0]).toEqual({ phase: 'loading', since: ms('18:10:00.000'), location: null, scene: 'maps/woods_preset.bundle', mode: 'pvp', raidId: null });
    expect(phases[1].since).toBe(ms('18:10:20.000'));
    expect(phases[4]).toEqual({ phase: 'raid', since: ms('18:12:00.000'), location: 'Woods', scene: 'maps/woods_preset.bundle', mode: 'pvp', raidId: 'ABC123' });
  });

  it('ends when the game says it stops, the server says it is over, the queue is left or the menus are back', () => {
    const raid = run(whole);
    expect(raidAfter(raid, step('18:40:00.000', 'stopping'), 'pvp')).toBe(NO_RAID);
    expect(raidAfter(raid, step('18:40:00.000', 'over', { location: 'Woods', raidId: 'ABC123' }), 'pvp')).toBe(NO_RAID);
    expect(raidAfter(raid, step('18:40:00.000', 'menu'), 'pvp')).toBe(NO_RAID);
    expect(raidAfter(run(whole.slice(0, 2)), step('18:10:40.000', 'aborted'), 'pvp')).toBe(NO_RAID);
    expect(raidAfter(raid, { type: 'session', at: at('19:00:00.000'), name: 'log_2026.12.17_19-00-00_1.0' }, 'unknown')).toBe(NO_RAID);
  });

  it('is not ended by the word that an earlier raid is over, which is read from another log', () => {
    const next = run([...whole, step('18:40:00.000', 'menu'), step('18:50:00.000', 'loading', { scene: 'maps/customs_preset.bundle' })]);
    // The first raid's end, read after the next raid began to load.
    expect(raidAfter(next, step('18:39:58.000', 'over', { location: 'Woods', raidId: 'ABC123' }), 'pvp')).toBe(next);
    // A raid with another number than the one going on.
    const second = run([step('18:51:00.000', 'found', { location: 'bigmap', raidId: 'XYZ789' }), step('18:52:00.000', 'started')], next);
    expect(raidAfter(second, step('18:52:30.000', 'over', { raidId: 'ABC123' }), 'pvp')).toBe(second);
    expect(raidAfter(second, step('19:20:00.000', 'over', { raidId: 'XYZ789' }), 'pvp')).toBe(NO_RAID);
  });

  it('keeps a raid’s clock when the player comes back into it after the game was restarted', () => {
    const starts = new Map<string, number>();
    run(whole, NO_RAID, starts);
    const back = run(
      [
        { type: 'session', at: at('18:20:00.000'), name: 'log_2026.12.17_18-20-00_1.0' },
        step('18:21:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }),
        step('18:21:30.000', 'found', { location: 'Woods', raidId: 'ABC123' }),
        step('18:22:00.000', 'started'),
      ],
      NO_RAID,
      starts,
    );
    expect(back).toMatchObject({ phase: 'raid', since: ms('18:12:00.000'), raidId: 'ABC123' });
  });

  it('takes other lines as they are', () => {
    const raid = run(whole);
    expect(raidAfter(raid, { type: 'mode', at: at('18:13:00.000'), mode: 'pve' }, 'pve')).toBe(raid);
    expect(raidAfter(raid, { type: 'insurance', at: at('18:13:00.000') }, 'pvp')).toBe(raid);
  });

  it('has ended without a word when it seems to go on longer than a raid or a queue can', () => {
    const raid = run(whole);
    expect(freshRaid(raid, raid.since + RAID_LONGEST)).toBe(raid);
    expect(freshRaid(raid, raid.since + RAID_LONGEST + 1)).toBe(NO_RAID);
    const queue = run(whole.slice(0, 2));
    expect(freshRaid(queue, queue.since + QUEUE_LONGEST)).toBe(queue);
    expect(freshRaid(queue, queue.since + QUEUE_LONGEST + 1)).toBe(NO_RAID);
    expect(freshRaid(NO_RAID, Date.now())).toBe(NO_RAID);
  });
});

describe('the raid’s map', () => {
  const has = (id: string) => ['customs', 'woods', 'factory', 'reserve', 'interchange', 'the-lab', 'streets-of-tarkov', 'ground-zero', 'shoreline', 'lighthouse'].includes(id);
  const on = (location: string | null, scene: string | null = null): Raid => ({ ...NO_RAID, phase: 'found', since: 1, location, scene });

  it('is named by the game in its own words', () => {
    const names: [string, string][] = [
      ['bigmap', 'customs'],
      ['Woods', 'woods'],
      ['factory4_day', 'factory'],
      ['factory4_night', 'factory'],
      ['RezervBase', 'reserve'],
      ['Interchange', 'interchange'],
      ['laboratory', 'the-lab'],
      ['TarkovStreets', 'streets-of-tarkov'],
      ['Sandbox', 'ground-zero'],
      ['Sandbox_high', 'ground-zero'],
      ['Shoreline', 'shoreline'],
      ['Lighthouse', 'lighthouse'],
    ];
    for (const [location, mapId] of names) expect(raidMap(on(location), has), location).toEqual({ mapId, ask: null });
  });

  it('is guessed from the map’s file while it loads, until the game names it', () => {
    const guess = (scene: string) => raidMap(on(null, scene), has).mapId;
    expect(guess('maps/woods_preset.bundle')).toBe('woods');
    expect(guess('maps/customs_preset.bundle')).toBe('customs');
    expect(guess('maps/factory_day_preset.bundle')).toBe('factory');
    expect(guess('maps/shopping_mall.bundle')).toBe('interchange');
    expect(guess('maps/rezerv_base_preset.bundle')).toBe('reserve');
    expect(guess('maps/laboratory_preset.bundle')).toBe('the-lab');
    expect(guess('maps/city_preset.bundle')).toBe('streets-of-tarkov');
    expect(guess('maps/sandbox_high_preset.bundle')).toBe('ground-zero');
    expect(guess('maps/something_new.bundle')).toBeNull();
    // The game's own name wins over the guess.
    expect(raidMap(on('bigmap', 'maps/woods_preset.bundle'), has).mapId).toBe('customs');
  });

  it('is asked of the player when the game names a place the app does not know, once', () => {
    expect(raidMap(on('Arena_Bay5'), has)).toEqual({ mapId: null, ask: 'Arena_Bay5' });
    expect(raidMap(on('Arena_Bay5'), has, { arena_bay5: 'factory' })).toEqual({ mapId: 'factory', ask: null });
    // "None of these" is an answer too.
    expect(raidMap(on('Arena_Bay5'), has, { arena_bay5: '' })).toEqual({ mapId: null, ask: null });
    // A map the app knows the name of but has no data for is not asked about.
    expect(raidMap(on('Labyrinth'), has)).toEqual({ mapId: null, ask: null });
    expect(raidMap(on('Labyrinth'), (id) => id === 'the-labyrinth')).toEqual({ mapId: 'the-labyrinth', ask: null });
  });

  it('is none when no raid is on', () => {
    expect(raidMap(NO_RAID, has)).toEqual({ mapId: null, ask: null });
  });
});

describe('the raid right now', () => {
  it('is kept as the lines come, and let go when it has gone on too long', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 18, 12, 30));
    expect(tellRaid(step('18:11:30.000', 'found', { location: 'Woods', raidId: 'ABC123' }), 'pve')).toMatchObject({ before: NO_RAID, after: { phase: 'found', mode: 'pve' }, again: false });
    expect(tellRaid(step('18:12:00.000', 'started'), 'pve').after.phase).toBe('raid');
    expect(useRaid.getState()).toMatchObject({ phase: 'raid', location: 'Woods', since: ms('18:12:00.000') });

    // The same raid, found again after a restart of the game.
    expect(tellRaid(step('18:12:20.000', 'found', { location: 'Woods', raidId: 'ABC123' }), 'pve').again).toBe(true);
    tellRaid(step('18:12:25.000', 'started'), 'pve');
    expect(useRaid.getState().since).toBe(ms('18:12:00.000'));

    // No end is ever logged (the game crashed): the raid is let go by itself.
    vi.advanceTimersByTime(RAID_LONGEST - 60_000);
    expect(useRaid.getState().phase).toBe('raid');
    vi.advanceTimersByTime(2 * 60_000);
    expect(useRaid.getState()).toBe(NO_RAID);
  });

  it('is none at once for a raid that the log holds from hours ago', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 23, 0));
    expect(tellRaid(step('18:12:00.000', 'started'), 'pvp').after).toBe(NO_RAID);
    expect(useRaid.getState()).toBe(NO_RAID);
  });
});
