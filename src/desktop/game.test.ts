// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Followed, LogContext } from '../app/logs.ts';
import { NO_RAID, RAID_LONGEST, useRaid } from '../app/raid.ts';
import { stopShots, useShots } from '../app/shots.ts';
import { useUI } from '../app/ui.tsx';
import type { MapPlan } from '../data/types.ts';
import { setupI18n } from '../i18n/index.ts';
import { parseShot } from '../map/position.ts';
import { useStore } from '../state/store.ts';
import { mapShown, watchPosition } from '../sync/position.ts';
import { gameNotice, gameSettled, gameStopped, nameRaidMap, onGameLine, saleText } from './game.ts';
import { resetDesktopPrefs, useDesktopPrefs } from './prefs.ts';
import { fakeShell } from './testing.ts';

// Pixels are metres on both maps.
const plan = (mapId: string) => ({ mapId, width: 4000, height: 4000, position: { flip: false, a: 1, b: 0, tx: 0, ty: 0, error: 0 } }) as unknown as MapPlan;
const MAPS = [
  { id: 'customs', name: 'Customs' },
  { id: 'woods', name: 'Woods' },
  { id: 'factory', name: 'Factory' },
];
vi.mock('../app/model.ts', async (original) => ({
  ...(await original<typeof import('../app/model.ts')>()),
  loadBundle: async (mode: string) => ({ mode, data: { maps: MAPS }, plans: new Map([['customs', plan('customs')], ['woods', plan('woods')]]) }),
}));

const NOW = new Date(2026, 11, 17, 18, 30);
const at = (time: string) => `2026-12-17 ${time}`;
const live: LogContext = { live: true, mode: 'pvp' };
const step = (time: string, name: Extract<Followed, { type: 'raid' }>['step'], more: Partial<Extract<Followed, { type: 'raid' }>> = {}): Followed => ({ type: 'raid', at: at(time), step: name, ...more });
const shot = (time: string, x: number, z: number) => parseShot(`2026-12-17[${time}]_${x}, 2, ${z}_0, 0.70711, 0, 0.70711_9.81 (0).png`)!;
const toasts = () => useUI.getState().toasts.map((t) => [t.title, t.sub]);
/** Lets the data "load" and what follows it run. */
const settle = () => vi.advanceTimersByTimeAsync(0);

let shell: ReturnType<typeof fakeShell>;
let front = false;

beforeAll(() => {
  setupI18n('en');
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  shell = fakeShell();
  // The game is the window in front, as when it is played.
  front = false;
  vi.spyOn(document, 'hasFocus').mockImplementation(() => front);
  window.location.hash = '#/';
});

afterEach(() => {
  gameStopped();
  stopShots();
  useUI.setState({ toasts: [] });
  resetDesktopPrefs();
  useStore.getState().setMode('pvp');
  localStorage.clear();
  shell.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a raid the game loads, in the Windows app', () => {
  it('opens the raid’s map on the map page and changes to the game mode played', async () => {
    window.location.hash = '#/map/customs';
    onGameLine(step('18:29:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }), { live: true, mode: 'pve' });
    await settle();
    expect(useRaid.getState()).toMatchObject({ phase: 'loading', mode: 'pve' });
    expect(useStore.getState().settings.mode).toBe('pve');
    expect(window.location.hash).toBe('#/map/woods');
  });

  it('leaves another page alone, and a map the player then chooses', async () => {
    window.location.hash = '#/quests';
    onGameLine(step('18:29:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }), live);
    await settle();
    expect(window.location.hash).toBe('#/quests');

    // The player looks at another map during the queue: the raid's later steps do not take it away.
    window.location.hash = '#/map/factory';
    onGameLine(step('18:29:20.000', 'matching'), live);
    onGameLine(step('18:29:50.000', 'found', { location: 'Woods', online: true, raidId: 'ABC123' }), live);
    onGameLine(step('18:29:58.000', 'started'), live);
    await settle();
    expect(window.location.hash).toBe('#/map/factory');
  });

  it('opens the map the game names when the map’s file hinted at another', async () => {
    window.location.hash = '#/map/factory';
    onGameLine(step('18:29:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }), live);
    await settle();
    expect(window.location.hash).toBe('#/map/woods');
    onGameLine(step('18:29:50.000', 'found', { location: 'bigmap', raidId: 'ABC123' }), live);
    await settle();
    expect(window.location.hash).toBe('#/map/customs');
  });

  it('does neither when the player turned it off, but still knows the raid', async () => {
    useDesktopPrefs.setState({ followRaid: false });
    window.location.hash = '#/map/customs';
    onGameLine(step('18:29:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }), { live: true, mode: 'pve' });
    await settle();
    expect(useStore.getState().settings.mode).toBe('pvp');
    expect(window.location.hash).toBe('#/map/customs');
    expect(useRaid.getState().phase).toBe('loading');
  });

  it('asks nothing of a raid already going on when the app starts: it shows its map, and says nothing of what was', async () => {
    window.location.hash = '#/map/customs';
    const history: LogContext = { live: false, mode: 'pvp' };
    onGameLine(step('18:10:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }), history);
    onGameLine(step('18:11:00.000', 'found', { location: 'Woods', online: true, raidId: 'ABC123' }), history);
    onGameLine(step('18:11:30.000', 'countdown'), history);
    onGameLine(step('18:11:40.000', 'started'), history);
    onGameLine({ type: 'flea', at: at('18:20:00.000'), sold: true, buyer: 'Nikita' }, history);
    await settle();
    expect(window.location.hash).toBe('#/map/customs');
    expect(shell.notices).toEqual([]);
    expect(toasts()).toEqual([]);

    gameSettled();
    await settle();
    expect(useRaid.getState()).toMatchObject({ phase: 'raid', location: 'Woods' });
    expect(window.location.hash).toBe('#/map/woods');
    expect(shell.notices).toEqual([]);
  });

  it('shows the raid on a map the player named, for a place the app did not know', async () => {
    window.location.hash = '#/map/customs';
    onGameLine(step('18:29:50.000', 'found', { location: 'Arena_Bay5', raidId: 'ABC123' }), live);
    await settle();
    expect(window.location.hash).toBe('#/map/customs');
    nameRaidMap('Arena_Bay5', 'factory');
    await settle();
    expect(useDesktopPrefs.getState().maps).toEqual({ arena_bay5: 'factory' });
    expect(window.location.hash).toBe('#/map/factory');
  });
});

describe('the player’s position and the raid', () => {
  it('is placed on the raid’s map whatever map is looked at, and leaves the map when the raid is over', async () => {
    const share = vi.fn();
    const stop = watchPosition(share);
    mapShown('customs', plan('customs'));
    useShots.setState({ on: true, folder: 'Screenshots', found: 1, shot: null, resume: null });
    onGameLine(step('18:29:50.000', 'found', { location: 'Woods', raidId: 'ABC123' }), live);
    onGameLine(step('18:29:58.000', 'started'), live);
    await settle();

    useShots.setState({ shot: shot('18-30', 1000, 500) });
    expect(share).toHaveBeenLastCalledWith(expect.objectContaining({ mapId: 'woods', x: 1000, z: 500 }));

    onGameLine(step('18:55:00.000', 'over', { location: 'Woods', raidId: 'ABC123' }), live);
    expect(useRaid.getState()).toBe(NO_RAID);
    expect(useShots.getState().shot).toBeNull();
    expect(share).toHaveBeenLastCalledWith(null);

    // After the raid the map looked at places the screenshots again, as without a raid.
    useShots.setState({ shot: shot('18-58', 1200, 600) });
    expect(share).toHaveBeenLastCalledWith(expect.objectContaining({ mapId: 'customs', x: 1200 }));
    stop();
  });

  it('leaves the map by itself when a raid never ends in the log (the game crashed)', async () => {
    const share = vi.fn();
    const stop = watchPosition(share);
    mapShown('woods', plan('woods'));
    useShots.setState({ on: true, folder: 'Screenshots', found: 1, shot: null, resume: null });
    onGameLine(step('18:29:50.000', 'found', { location: 'Woods', raidId: 'ABC123' }), live);
    onGameLine(step('18:29:58.000', 'started'), live);
    await settle();
    useShots.setState({ shot: shot('18-30', 1000, 500) });
    expect(share).toHaveBeenLastCalledWith(expect.objectContaining({ mapId: 'woods' }));

    // No raid lasts this long: it ended without a word.
    await vi.advanceTimersByTimeAsync(RAID_LONGEST + 60_000);
    expect(useRaid.getState()).toBe(NO_RAID);
    expect(useShots.getState().shot).toBeNull();
    expect(share).toHaveBeenLastCalledWith(null);
    stop();
  });

  it('is taken off the map when the next raid begins to load', async () => {
    useShots.setState({ on: true, folder: 'Screenshots', found: 1, shot: shot('18-20', 1000, 500), resume: null });
    onGameLine(step('18:29:00.000', 'loading', { scene: 'maps/customs_preset.bundle' }), live);
    await settle();
    expect(useShots.getState().shot).toBeNull();
  });

  it('is placed on no map when the raid’s map has no picture to place it on', async () => {
    const share = vi.fn();
    const stop = watchPosition(share);
    mapShown('customs', plan('customs'));
    useShots.setState({ on: true, folder: 'Screenshots', found: 1, shot: null, resume: null });
    onGameLine(step('18:29:50.000', 'found', { location: 'factory4_day', raidId: 'ABC123' }), live);
    await settle();
    useShots.setState({ shot: shot('18-30', 10, 5) });
    expect(share).toHaveBeenLastCalledWith(null);
    stop();
  });
});

describe('Windows notifications of what happens in the game', () => {
  const raid = [
    step('18:29:00.000', 'loading', { scene: 'maps/woods_preset.bundle' }),
    step('18:29:20.000', 'matching'),
    step('18:29:50.000', 'found', { location: 'Woods', online: true, raidId: 'ABC123' }),
    step('18:29:55.000', 'countdown'),
    step('18:29:59.000', 'started'),
  ];

  it('tell of a match found and of the raid starting, once each', async () => {
    for (const line of raid) {
      onGameLine(line, live);
      await settle();
    }
    expect(shell.notices).toEqual([
      { title: 'Match found', body: 'Woods' },
      { title: 'The raid is starting', body: 'Woods' },
    ]);
  });

  it('tell of a raid that starts without a countdown, as a Scav’s may', async () => {
    for (const line of raid.filter((l) => l.type === 'raid' && l.step !== 'countdown')) {
      onGameLine(line, live);
      await settle();
    }
    expect(shell.notices.map((n) => n.title)).toEqual(['Match found', 'The raid is starting']);
  });

  it('say nothing of a match for a raid on the player’s own computer, or one the player comes back into', async () => {
    onGameLine(step('18:29:50.000', 'found', { location: 'Woods', online: false, raidId: 'LOCAL1' }), live);
    await settle();
    expect(shell.notices).toEqual([]);
    onGameLine(step('18:29:59.000', 'started'), live);
    await settle();
    expect(shell.notices.map((n) => n.title)).toEqual(['The raid is starting']);

    // The game is restarted in the middle of an online raid.
    onGameLine(step('18:29:59.500', 'menu'), live);
    onGameLine(step('18:30:00.000', 'found', { location: 'Woods', online: true, raidId: 'ABC123' }), live);
    onGameLine(step('18:30:05.000', 'started'), live);
    await settle();
    shell.notices.length = 0;
    onGameLine({ type: 'session', at: at('18:31:00.000'), name: 'log_2026.12.17_18-31-00_1.0' }, live);
    onGameLine(step('18:31:30.000', 'found', { location: 'Woods', online: true, raidId: 'ABC123' }), live);
    await settle();
    expect(shell.notices).toEqual([]);
  });

  it('tell of a sale and of the insurance, and nothing of an offer that ran out', async () => {
    onGameLine({ type: 'flea', at: at('18:29:00.000'), sold: true, buyer: 'Nikita', count: 2, got: [{ tpl: '5449016a4bdc2d6f028b456f', count: 123456 }] }, live);
    onGameLine({ type: 'flea', at: at('18:29:10.000'), sold: false }, live);
    onGameLine({ type: 'insurance', at: at('18:29:20.000') }, live);
    await settle();
    expect(shell.notices).toEqual([
      { title: 'Sold on the Flea Market', body: 'Nikita bought 2 items · +123,456 ₽' },
      { title: 'Your insured gear is back', body: 'Collect it from the messages in the game before its time runs out.' },
    ]);
  });

  it('come only for the kinds the player left on', async () => {
    useDesktopPrefs.setState({ notify: { match: false, raid: true, quest: true, flea: false, insurance: true } });
    for (const line of raid) {
      onGameLine(line, live);
      await settle();
    }
    onGameLine({ type: 'flea', at: at('18:30:00.000'), sold: true }, live);
    await settle();
    expect(shell.notices.map((n) => n.title)).toEqual(['The raid is starting']);
    expect(toasts().map(([title]) => title)).toEqual(['The raid is starting']);
  });

  it('are a message in the app instead while the app is the window in front', async () => {
    front = true;
    onGameLine({ type: 'insurance', at: at('18:29:20.000') }, live);
    await settle();
    expect(shell.notices).toEqual([]);
    expect(toasts()).toEqual([['Your insured gear is back', 'Collect it from the messages in the game before its time runs out.']]);

    // Where the app already says it itself (a quest), only the notification is added.
    front = false;
    useUI.setState({ toasts: [] });
    gameNotice('quest', 'Done in the game: Debut', undefined, true);
    await settle();
    expect(toasts()).toEqual([]);
    expect(shell.notices).toEqual([{ title: 'Done in the game: Debut' }]);
  });
});

describe('what a sale says', () => {
  const sale = (more: object) => saleText({ type: 'flea', at: at('18:00:00.000'), sold: true, ...more });

  it('names the buyer, how many, and the money that came', () => {
    expect(sale({ buyer: 'Nikita', count: 1, got: [{ tpl: '5696686a4bdc2da3298b456a', count: 250 }] })).toBe('Nikita bought 1 item · +$250');
    expect(sale({ buyer: 'Nikita' })).toBe('Bought by Nikita');
    expect(sale({ count: 3, got: [{ tpl: '569668774bdc2da2298b4568', count: 90 }, { tpl: '5449016a4bdc2d6f028b456f', count: 1000 }] })).toBe('3 items sold · +€90 + 1,000 ₽');
  });

  it('says nothing it does not know: other things than money are left out', () => {
    expect(sale({ got: [{ tpl: '59faff1d86f7746c51718c9c', count: 1 }] })).toBeUndefined();
    expect(sale({})).toBeUndefined();
  });
});
