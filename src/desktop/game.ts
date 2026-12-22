/**
 * What the Windows app does with what the game's log says, beyond marking quests (app/live.ts): the
 * raid's state for the top of the window (app/raid.ts), the raid's map and game mode shown by
 * themselves, the player's position taken off the map when the raid is over, and a Windows
 * notification for the events the player chose.
 */
import type { Followed, LogContext, LogLine } from '../app/logs.ts';
import { loadBundle } from '../app/model.ts';
import { NO_RAID, raidMap, resetRaid, tellRaid, useRaid, whenRaidLapses, type Raid } from '../app/raid.ts';
import { parseRoute, replace } from '../app/route.ts';
import { clearShot } from '../app/shots.ts';
import { notify } from '../app/timers.ts';
import { toast } from '../app/ui.tsx';
import { num } from '../format.ts';
import i18n from '../i18n/index.ts';
import { useStore } from '../state/store.ts';
import { raidOn } from '../sync/position.ts';
import { useDesktopPrefs, type GameEvent } from './prefs.ts';

/**
 * Tells the player of something in the game, if they chose to hear of that kind: a message in the
 * app when its window shows, and a Windows notification when the window is not in front (the game
 * is). `quiet` leaves the message in the app to the caller.
 */
export function gameNotice(event: GameEvent, title: string, body?: string, quiet = false) {
  if (!useDesktopPrefs.getState().notify[event]) return;
  const visible = document.visibilityState === 'visible';
  if (visible && !quiet) toast({ title, sub: body, icon: 'live' });
  if (!visible || !document.hasFocus()) void notify(title, `game:${event}`, body);
}

/** The game's own ids of the three kinds of money. */
const MONEY: Record<string, (amount: string) => string> = {
  '5449016a4bdc2d6f028b456f': (amount) => `${amount} ₽`,
  '5696686a4bdc2da3298b456a': (amount) => `$${amount}`,
  '569668774bdc2da2298b4568': (amount) => `€${amount}`,
};

/** What a sale on the flea market says: who bought how many, and the money that came. */
export function saleText(line: Extract<LogLine, { type: 'flea' }>): string | undefined {
  const { buyer, count } = line;
  const who =
    buyer && count ? i18n.t('notice.saleBuyerCount', { buyer, count })
    : buyer ? i18n.t('notice.saleBuyer', { buyer })
    : count ? i18n.t('notice.saleCount', { count })
    : null;
  const money = (line.got ?? []).filter((g) => MONEY[g.tpl]).map((g) => MONEY[g.tpl](num(g.count)));
  return [who, money.length ? `+${money.join(' + ')}` : null].filter(Boolean).join(' · ') || undefined;
}

/**
 * The map last opened by itself for the raid going on: each raid moves the map page once, and once
 * more if the game then names another map than the map's file hinted at. After that the player may
 * look at any map.
 */
let opened: string | null = null;

/**
 * Shows a raid's game mode and map, as the player chose (the mode with `start`, when the raid
 * begins to load), and lets the raid's map place the player's position for friends. Gives the
 * map's name, for a notification.
 */
async function show(raid: Raid, start: boolean): Promise<string | null> {
  const follow = () => useDesktopPrefs.getState().followRaid;
  if (start) opened = null;
  if (start && follow() && raid.mode !== 'unknown' && useStore.getState().settings.mode !== raid.mode) useStore.getState().setMode(raid.mode);
  const bundle = await loadBundle(raid.mode === 'unknown' ? useStore.getState().settings.mode : raid.mode).catch(() => null);
  if (!bundle) return raid.location;
  const { mapId } = raidMap(raid, (id) => bundle.data.maps.some((m) => m.id === id), useDesktopPrefs.getState().maps);
  // The raid may have ended, or another begun, while the data loaded: then this one shows nothing.
  const now = useRaid.getState();
  if (now.phase !== 'idle' && now.location === raid.location && now.scene === raid.scene) {
    raidOn(mapId, mapId ? bundle.plans.get(mapId) : undefined);
    if (mapId && mapId !== opened && follow()) {
      opened = mapId;
      const route = parseRoute(window.location.hash);
      if (route.page === 'map' && route.arg !== mapId) replace('map', mapId);
    }
  }
  return (mapId && bundle.data.maps.find((m) => m.id === mapId)?.name) || raid.location;
}

/** The raid is over, or the queue was left: the position leaves the map, for friends too. */
function raidEnded() {
  opened = null;
  raidOn(null);
  clearShot();
}

// A raid the log never ended (the game crashed) is over when it has gone on too long to be true.
whenRaidLapses(raidEnded);

/** What a step of a raid sets off, as it happens. */
function raidChanged(before: Raid, after: Raid, line: Followed, again: boolean) {
  if (after.phase === 'idle') {
    raidEnded();
    return;
  }
  // A new raid loads: a position left from the last one is not where the player is now.
  const start = before.phase === 'idle' || (line.type === 'raid' && line.step === 'loading');
  if (start) clearShot();
  const step = line.type === 'raid' ? line.step : null;
  void show(after, start).then((map) => {
    // A raid on the player's own computer has no queue, and one come back to was found before.
    if (step === 'found' && !again && line.type === 'raid' && line.online !== false) gameNotice('match', i18n.t('notice.match'), map ?? undefined);
    // Once a raid: at the countdown, or when it begins without one (as a Scav it may).
    else if (before.phase !== 'countdown' && (step === 'countdown' || step === 'started')) gameNotice('raid', i18n.t('notice.raid'), map ?? undefined);
  });
}

/** Takes what the followed log says (app/live.ts hands it over in the Windows app). */
export function onGameLine(line: Followed, context: LogContext) {
  if (line.type === 'raid' || line.type === 'session') {
    const { before, after, again } = tellRaid(line, context.mode);
    if (context.live && after !== before) raidChanged(before, after, line, again);
    return;
  }
  if (!context.live) return;
  if (line.type === 'flea' && line.sold) gameNotice('flea', i18n.t('notice.sale'), saleText(line));
  else if (line.type === 'insurance') gameNotice('insurance', i18n.t('notice.insurance'), i18n.t('notice.insuranceText'));
}

/**
 * The log has been read up to now: a raid that is going on already (the app was started in the
 * middle of it) gets its map and mode shown, without a word about what happened before.
 */
export function gameSettled() {
  const raid = useRaid.getState();
  if (raid.phase !== 'idle') void show(raid, true);
}

/** The game is no longer followed: no raid is known. */
export function gameStopped() {
  opened = null;
  raidOn(null);
  resetRaid();
}

/** The player named the map of a place the app did not know: the raid going on is shown there. */
export function nameRaidMap(location: string, mapId: string) {
  useDesktopPrefs.setState((p) => ({ maps: { ...p.maps, [location.toLowerCase()]: mapId } }));
  const raid = useRaid.getState();
  if (raid.phase !== 'idle') void show(raid, false);
}

/** The app's map of the raid going on, if there is one and the app knows its map (`has` says which maps the app has). */
export function useRaidMapId(has: (mapId: string) => boolean): string | null {
  const raid = useRaid();
  const taught = useDesktopPrefs((p) => p.maps);
  return raid === NO_RAID ? null : raidMap(raid, has, taught).mapId;
}
