/**
 * Following the game while the player plays (Chrome and Edge on a computer): a quest is marked the
 * moment the game logs it, in the game mode of that session. It keeps going when the panel closes.
 */
import { create } from 'zustand';
import type { TaskMark } from '../domain/quests.ts';
import i18n from '../i18n/index.ts';
import { useStore } from '../state/store.ts';
import { followLogs, type LogEvent } from './logs.ts';
import { loadBundle } from './model.ts';
import { toast } from './ui.tsx';

let stop: (() => void) | null = null;

export const useLive = create<{ on: boolean }>(() => ({ on: false }));

function onEvent(e: LogEvent) {
  const id = e.taskId;
  if (!id || e.status === 'started') return;
  const st = useStore.getState();
  const mode = e.mode === 'unknown' ? st.settings.mode : e.mode;
  const profile = st.profiles[mode];
  const mark: TaskMark = e.status === 'finished' ? 'done' : 'failed';
  if (profile.tasks[id] === mark) return;
  st.replaceProfile({ ...profile, tasks: { ...profile.tasks, [id]: mark } }, mode);
  void loadBundle(mode).then(
    (b) => b.data.tasks.find((t) => t.id === id)?.name ?? id,
    () => id,
  ).then((quest) => toast({ title: i18n.t(mark === 'done' ? 'live.done' : 'live.failed', { quest }), icon: 'live' }));
}

/** Asks for the Logs folder and starts following it. Throws when the folder is not given. */
export async function startLive(): Promise<void> {
  if (stop) return;
  stop = await followLogs(onEvent);
  useLive.setState({ on: true });
}

export function stopLive() {
  stop?.();
  stop = null;
  useLive.setState({ on: false });
}
