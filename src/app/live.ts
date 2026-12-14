/**
 * Following the game while the player plays (Chrome and Edge on a computer): a quest is marked the
 * moment the game logs it, in the game mode of that session. The game logs neither the level nor the
 * faction, so the quest itself tells what it can: a quest only one faction gets sets the faction, and
 * one that needs a higher level or loyalty level than the profile has raises it. It keeps going when
 * the panel closes.
 */
import type { TaskMark } from '../domain/quests.ts';
import i18n from '../i18n/index.ts';
import { MAX_LEVEL, type Profile } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { useLive } from './liveFlag.ts';
import { saveFolder, setFollowing, type LogsFolder } from './logsFolder.ts';
import { followLogs, logHints, type LogEvent, type LogHints } from './logs.ts';
import { loadBundle } from './model.ts';
import { toast } from './ui.tsx';

let stop: (() => void) | null = null;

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
    },
    () => {
      if (changed) toast({ title: markTitle(id), icon: 'live' });
    },
  );
}

/**
 * Starts following the game: in the folder remembered from before, or in one the player picks. Throws
 * when no folder is given or it cannot be read. The folder and the following are remembered, so a
 * reload picks up again.
 */
export async function startLive(folder?: LogsFolder): Promise<void> {
  if (stop) return;
  const follow = await followLogs(applyLiveEvent, folder);
  stop = follow.stop;
  void saveFolder(follow.root);
  setFollowing(true);
  useLive.setState({ on: true, resume: null });
}

export function stopLive() {
  stop?.();
  stop = null;
  setFollowing(false);
  useLive.setState({ on: false, resume: null });
}
