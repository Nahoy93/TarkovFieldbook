/**
 * What the player does, with an undo toast each: quests done or failed (and what that opens), a
 * whole chain marked at once, a hideout level built (its items used up, its build time counted down
 * if the player wants).
 */
import { computeTaskStates, marksWithPrerequisites } from '../domain/quests.ts';
import { isCurrency } from '../domain/items.ts';
import { num, shortDuration } from '../format.ts';
import i18n from '../i18n/index.ts';
import { applyPatches, timerKey, undoPatches, type Profile } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { isActive, needKey, type Model } from './model.ts';
import { askToNotify } from './timers.ts';
import { toast } from './ui.tsx';

const current = () => {
  const s = useStore.getState();
  return { mode: s.settings.mode, profile: s.profiles[s.settings.mode] };
};
/**
 * Undoes only what the action changed (`before` to the profile right after it), so an older toast's
 * undo keeps the marks made since.
 */
const restore = ({ mode, profile }: ReturnType<typeof current>) => {
  const patches = undoPatches(profile, useStore.getState().profiles[mode]);
  return () => {
    const s = useStore.getState();
    s.replaceProfile(applyPatches(s.profiles[mode], patches), mode);
  };
};

/** Quests that a change opens: not active before, active after. */
function opened(m: Model, before: Profile, after: Profile): string[] {
  const progress = (p: Profile) => ({ faction: p.faction, level: p.level, tasks: p.tasks, traders: p.traders });
  const a = computeTaskStates(m.tasks, progress(before));
  const b = computeTaskStates(m.tasks, progress(after));
  return m.tasks.filter((t) => !isActive(a.get(t.id)) && isActive(b.get(t.id))).map((t) => t.name);
}

const list = (names: string[]) =>
  names.length > 3 ? i18n.t('toast.andMore', { names: names.slice(0, 3).join(', '), count: names.length - 3 }) : names.join(', ');

export function setTaskMark(m: Model, taskId: string, mark: 'done' | 'failed' | null) {
  const before = current();
  useStore.getState().markTasks({ [taskId]: mark });
  const after = current().profile;
  const t = m.task.get(taskId);
  if (!t) return;
  if (mark === 'done') {
    const open = opened(m, before.profile, after);
    toast({
      title: i18n.t('toast.done', { quest: t.name }),
      sub: open.length ? i18n.t('toast.opened', { quests: list(open) }) : t.rewards.xp ? `+${num(t.rewards.xp)} XP` : undefined,
      icon: 'check',
      undo: restore(before),
    });
  } else if (mark === 'failed') toast({ title: i18n.t('toast.failed', { quest: t.name }), icon: 'close', undo: restore(before) });
  else toast({ title: i18n.t('toast.reset', { quest: t.name }), icon: 'undo', undo: restore(before) });
}

/** A quest started in the game, or not any more: started quests come first on the maps and the overview. */
export function setStarted(m: Model, taskId: string, on: boolean) {
  const before = current();
  useStore.getState().setStarted(taskId, on);
  toast({ title: i18n.t(on ? 'toast.started' : 'toast.notStarted', { quest: m.taskName(taskId) }), icon: on ? 'play' : 'undo', undo: restore(before) });
}

/** For players who start mid-wipe: the quest and everything before it. */
export function markChain(m: Model, taskId: string) {
  const before = current();
  const changes = marksWithPrerequisites(taskId, m.tasks, before.profile.tasks);
  const n = Object.keys(changes).length;
  useStore.getState().markTasks(changes);
  toast({
    title: i18n.t('toast.chain', { count: n }),
    sub: i18n.t('toast.chainSub', { quest: m.taskName(taskId) }),
    icon: 'check',
    undo: restore(before),
  });
}

/**
 * Builds a station's next level: the items it takes are used up from what was collected, as when the
 * build starts in the game. With `countdown` the build time counts down from now, and the app says
 * when it is done. Building ends a countdown of the station's level before.
 */
export function buildLevel(m: Model, stationId: string, { countdown = false } = {}) {
  const before = current();
  const s = m.station.get(stationId);
  if (!s) return;
  const built = before.profile.hideout[stationId] ?? 0;
  const level = s.levels.find((l) => l.level === built + 1);
  if (!level) return;
  const items = { ...before.profile.items };
  for (const r of level.items) {
    if (isCurrency(r.item)) continue;
    const key = needKey(r.item.id, r.foundInRaid);
    const left = (items[key] ?? 0) - r.count;
    if (left > 0) items[key] = left;
    else delete items[key];
  }
  const timers = { ...before.profile.timers };
  const key = timerKey('build', stationId);
  delete timers[key];
  const counting = countdown && level.constructionTime > 0;
  if (counting) timers[key] = { level: level.level, doneAt: new Date(Date.now() + level.constructionTime * 1000).toISOString() };
  useStore
    .getState()
    .replaceProfile({ ...before.profile, hideout: { ...before.profile.hideout, [stationId]: built + 1 }, items, timers }, before.mode);
  if (counting) {
    askToNotify();
    toast({
      title: i18n.t('toast.building', { station: s.name, level: level.level }),
      sub: i18n.t('toast.buildingSub', { time: shortDuration(level.constructionTime) }),
      icon: 'clock',
      undo: restore(before),
    });
  } else toast({ title: i18n.t('toast.built', { station: s.name, level: built + 1 }), sub: i18n.t('toast.builtSub'), icon: 'hideout', undo: restore(before) });
}
