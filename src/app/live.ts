/**
 * Following the game while the player plays (the Windows app, and Chrome and Edge on a computer): a
 * quest is marked the moment the game logs it, in the game mode of that session. The game logs
 * neither the level nor the faction, so the quest itself tells what it can: a quest only one faction
 * gets sets the faction, and one that needs a higher level or loyalty level than the profile has
 * raises it. It keeps going when the panel closes.
 */
import { inShell, onShell } from '../desktop/bridge.ts';
import { gameNotice, gameSettled, gameStopped, onGameLine } from '../desktop/game.ts';
import { shellFolder } from '../desktop/state.ts';
import type { TaskMark } from '../domain/quests.ts';
import i18n from '../i18n/index.ts';
import { MAX_LEVEL, type Profile } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { useLive } from './liveFlag.ts';
import { folderSource, shellSource, type LogSource } from './logSource.ts';
import { pickFolder, saveFolder, setFollowing, type LogsFolder } from './logsFolder.ts';
import { followLogs, logHints, type Followed, type LogContext, type LogEvent, type LogHints } from './logs.ts';
import { loadBundle } from './model.ts';
import { toast } from './ui.tsx';

let stop: (() => void) | null = null;
let starting: Promise<void> | null = null;

/** How often a browser looks at the Logs folder, in milliseconds. */
const EVERY = 4000;
/** … and the Windows app, whose shell says when a log grew: only in case that was missed. */
const EVERY_SHELL = 20_000;

/** One thing the log raised: a short label ("nivå 23", "USEC", "Prapor LL3") and the reason. */
export interface ProfileChange {
  short: string;
  text: string;
}

/** What the hints raise in a profile: the faction, the level and loyalty levels, never down. */
export function raiseProfile(
  profile: Profile,
  hints: LogHints,
  name: { quest: (id: string) => string; trader: (id: string) => string },
): { profile: Profile; changes: ProfileChange[] } {
  let next = profile;
  const changes: ProfileChange[] = [];
  if (hints.faction && profile.faction !== hints.faction.side) {
    const side = hints.faction.side.toUpperCase();
    next = { ...next, faction: hints.faction.side };
    changes.push({ short: side, text: i18n.t('live.faction', { side, quest: name.quest(hints.faction.taskId) }) });
  }
  if (hints.level && hints.level.min > profile.level) {
    const level = Math.min(MAX_LEVEL, hints.level.min);
    next = { ...next, level };
    changes.push({ short: i18n.t('import.updatedLevel', { level }), text: i18n.t('live.level', { level, quest: name.quest(hints.level.taskId) }) });
  }
  for (const [traderId, { level, taskId }] of Object.entries(hints.traders)) {
    if (level <= (next.traders[traderId] ?? 1)) continue;
    next = { ...next, traders: { ...next.traders, [traderId]: level } };
    const trader = name.trader(traderId);
    changes.push({ short: `${trader} LL${level}`, text: i18n.t('live.trader', { trader, level, quest: name.quest(taskId) }) });
  }
  return { profile: next, changes };
}

/** What one quest event from the game does to the progress of its mode (exported for the tests). */
export function applyLiveEvent(e: LogEvent) {
  const id = e.taskId;
  if (!id) return;
  const st = useStore.getState();
  const mode = e.mode === 'unknown' ? st.settings.mode : e.mode;
  const profile = st.profiles[mode];
  const mark: TaskMark | null = e.status === 'finished' ? 'done' : e.status === 'failed' ? 'failed' : null;
  const marked = mark !== null && profile.tasks[id] !== mark;
  const begun = e.status === 'started' && !profile.tasks[id] && !profile.started[id];
  if (marked) {
    const started = { ...profile.started };
    delete started[id];
    st.replaceProfile({ ...profile, tasks: { ...profile.tasks, [id]: mark }, started }, mode);
  } else if (begun) st.replaceProfile({ ...profile, started: { ...profile.started, [id]: true } }, mode);
  const changed = marked || begun;
  const markTitle = (quest: string) => i18n.t(begun ? 'live.started' : mark === 'done' ? 'live.done' : 'live.failed', { quest });
  void loadBundle(mode).then(
    (b) => {
      const tasks = new Map(b.data.tasks.map((t) => [t.id, t]));
      const quest = tasks.get(id)?.name ?? id;
      const { profile: next, changes } = raiseProfile(useStore.getState().profiles[mode], logHints([id], tasks, b.data.traders), {
        quest: (x) => tasks.get(x)?.name ?? x,
        trader: (x) => b.data.traders.find((t) => t.id === x)?.name ?? x,
      });
      if (changes.length) useStore.getState().replaceProfile(next, mode);
      if (!changed && !changes.length) return;
      toast({ title: changed ? markTitle(quest) : i18n.t('live.profile'), sub: changes.map((c) => c.text).join(' · ') || undefined, icon: 'live' });
      // The Windows app also says so over the game, when a quest is done or failed.
      if (marked && inShell()) gameNotice('quest', markTitle(quest), undefined, true);
    },
    () => {
      if (changed) toast({ title: markTitle(id), icon: 'live' });
    },
  );
}

/**
 * What the followed logs say: a quest of the session's mode is marked as it comes. The Windows app
 * also follows the raid and tells of sales and the insurance (desktop/game.ts).
 */
function onLine(line: Followed, context: LogContext) {
  if (line.type === 'quest' && context.live) applyLiveEvent({ ...line, mode: context.mode, profile: context.profile });
  else if (inShell()) onGameLine(line, context);
}

/**
 * Starts following the game: in the folder remembered from before, or in one the player picks; the
 * Windows app follows the Logs folder its shell found (or the player chose there), and asks nothing.
 * Throws when no folder is given ("AbortError"), the Windows app knows none ("NotFoundError"), or it
 * cannot be read. The folder and the following are remembered, so a reload picks up again.
 */
export function startLive(folder?: LogsFolder): Promise<void> {
  if (stop) return Promise.resolve();
  starting ??= begin(folder).finally(() => {
    starting = null;
  });
  return starting;
}

async function begin(folder?: LogsFolder): Promise<void> {
  let source: LogSource;
  let handle: LogsFolder | null = null;
  if (inShell()) {
    const known = await shellFolder('logs');
    if (!known?.there) throw new DOMException("The game's Logs folder was not found", 'NotFoundError');
    source = shellSource(known.name ?? 'Logs');
  } else {
    handle = folder ?? (await pickFolder({ id: 'tarkov-logs' }));
    source = folderSource(handle);
  }
  const following = await followLogs(source, onLine, handle ? EVERY : EVERY_SHELL);
  // The Windows app's shell says when a log grew, also while the game is in front.
  const off = handle ? null : onShell((e) => e.t === 'logs' && following.look());
  stop = () => {
    following.stop();
    off?.();
  };
  if (handle) void saveFolder(handle);
  else gameSettled();
  setFollowing(true);
  useLive.setState({ on: true, resume: null });
}

export function stopLive() {
  stop?.();
  stop = null;
  if (inShell()) gameStopped();
  setFollowing(false);
  useLive.setState({ on: false, resume: null });
}
