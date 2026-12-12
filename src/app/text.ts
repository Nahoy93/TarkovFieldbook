/** Texts made from the data: why a quest is locked, and which locked quests are close to opening. */
import type { TFunction } from 'i18next';
import type { LockReason } from '../domain/quests.ts';
import { isActive, type Model } from './model.ts';

export function reasonText(t: TFunction, m: Model, r: LockReason): string {
  switch (r.kind) {
    case 'level':
      return t('reason.level', { level: r.level });
    case 'task':
      return r.status.includes('failed') && !r.status.includes('complete')
        ? t('reason.taskFailed', { quest: m.taskName(r.taskId) })
        : t('reason.task', { quest: m.taskName(r.taskId) });
    case 'trader':
      return t('reason.trader', { trader: m.traderName(r.traderId), level: r.level });
    case 'tier':
      return t('reason.tier', { trader: m.traderName(r.traderId), level: r.level, done: r.done, needed: r.needed });
    case 'anyTask':
      return t('reason.anyTask', { quests: r.taskIds.map((id) => m.taskName(id)).join(', ') });
    case 'progress':
      return r.type === 'dialogue' ? t('reason.dialogue') : t('reason.progress');
    case 'note':
      return r.text;
    case 'chosen':
      return t('reason.chosen', { quests: r.taskIds.map((id) => m.taskName(id)).join(', ') });
  }
}

/** Locked quests that are close: one quest, a few levels or a loyalty level away. */
export function nearUnlocks(m: Model): { taskId: string; reasons: LockReason[]; score: number }[] {
  const p = m.profile;
  const out: { taskId: string; reasons: LockReason[]; score: number }[] = [];
  for (const t of m.tasks) {
    const s = m.states.get(t.id);
    if (s?.status !== 'locked' || s.reasons.some((r) => r.kind === 'chosen')) continue;
    let score = 0;
    let near = true;
    for (const r of s.reasons) {
      if (r.kind === 'level') {
        const gap = r.level - p.level;
        near &&= gap <= 3;
        score += gap;
      } else if (r.kind === 'task') {
        near &&= isActive(m.states.get(r.taskId));
        score += 1;
      } else if (r.kind === 'trader') {
        near &&= r.level - (p.traders[r.traderId] ?? 1) <= 1;
        score += 2;
      } else if (r.kind === 'tier') {
        near &&= r.needed - r.done <= 2 && r.level <= (p.traders[r.traderId] ?? 1);
        score += r.needed - r.done;
      } else near = false;
    }
    if (near && s.reasons.length) out.push({ taskId: t.id, reasons: s.reasons, score: score + s.reasons.length });
  }
  return out.sort((a, b) => a.score - b.score);
}
