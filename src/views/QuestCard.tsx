import { useTranslation } from 'react-i18next';
import { KeyIcon } from '../components/controls.tsx';
import type { Lookups } from '../data/useGameData.ts';
import type { ProgressRequirement, Task, TaskRequirement, TraderRequirement } from '../data/types.ts';
import { traderRequirementMet, type TaskMark, type TaskState } from '../domain/quests.ts';
import type { Format } from '../format.ts';

interface Props {
  task: Task;
  state: TaskState;
  level: number;
  traderLevels: Record<string, number>;
  lookups: Lookups;
  format: Format;
  onMark: (mark: TaskMark | null) => void;
  onMarkChain: () => void;
}

const STATUS_CLASS = { available: 'p-avail', maybe: 'p-maybe', locked: 'p-locked', done: 'p-done', failed: 'p-failed' } as const;

export function QuestCard({ task, state, level, traderLevels, lookups, format, onMark, onMarkChain }: Props) {
  const { t } = useTranslation();
  const finished = state.status === 'done' || state.status === 'failed';
  const lockedByTasks = state.reasons.some((r) => r.kind === 'task');

  const requirementMet = (req: TaskRequirement) =>
    !state.reasons.some((r) => r.kind === 'task' && r.taskId === req.taskId);

  const traderRequirement = (req: TraderRequirement) => {
    const values = { trader: lookups.traderName(req.traderId), value: format.number(req.value), compare: req.compare, type: req.type };
    if (req.type === 'level') return t('quests.traderReq.level', values);
    if (req.type === 'reputation') return t('quests.traderReq.reputation', values);
    return t('quests.traderReq.other', values);
  };

  const progressRequirement = (req: ProgressRequirement) => {
    const trader = lookups.traderName(req.traderIds[0] ?? task.traderId);
    if (req.type === 'globalVariable') return t('quests.progressReq.globalVariable', { trader });
    if (req.type === 'dialogue') return t('quests.progressReq.dialogue', { trader });
    return t('quests.progressReq.other');
  };

  const r = task.rewards;
  const hasRewards = r.xp > 0 || r.standing.length || r.items.length || r.offers.length || r.skills.length || r.traders.length;
  const hasRequirements =
    task.minLevel > 1 || task.requires.length || task.traderRequirements.length || task.progress.length || task.keys.length;
  const mapName = lookups.mapName(task.mapId);

  return (
    <article className={`q is-${state.status}`} aria-labelledby={`q-${task.id}`}>
      <div className="qb">
        <div className="qh">
          <h3 id={`q-${task.id}`}>{task.name}</h3>
          <span className="tg">{lookups.traderName(task.traderId)}</span>
          <span className="tg">{mapName ?? t('quests.anyMap')}</span>
          <span className={level >= task.minLevel ? 'tg' : 'tg hot'}>{t('quests.levelTag', { level: task.minLevel })}</span>
          {task.kappa && <span className="tg">Kappa</span>}
          {task.lightkeeper && <span className="tg">Lightkeeper</span>}
          {task.faction !== 'any' && (
            <span className="tg hot">{t('quests.factionOnly', { faction: task.faction.toUpperCase() })}</span>
          )}
        </div>

        {task.objectives.length > 0 && (
          <ul className="qo" aria-label={t('quests.objectives')}>
            {task.objectives.map((o) => (
              <li key={o.id}>
                {o.description}
                {o.optional && <span className="opt"> ({t('quests.optional')})</span>}
                {o.foundInRaid && (
                  <abbr className="fir" title={t('quests.firTitle')}>
                    {t('quests.fir')}
                  </abbr>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="qx">
          <section aria-label={t('quests.requirements')}>
            <h4>{t('quests.requirements')}</h4>
            <div className="cl">
              {!hasRequirements && <span className="chip">{t('quests.noRequirements')}</span>}
              {task.minLevel > 1 && (
                <span className={level >= task.minLevel ? 'chip ok' : 'chip no'}>
                  {t('quests.reqLevel', { level: task.minLevel })}
                </span>
              )}
              {task.requires.map((req) => {
                const done = finished || requirementMet(req);
                const statuses = req.status
                  .map((s) => (s === 'complete' || s === 'failed' || s === 'active' ? t(`quests.reqStatus.${s}`) : s))
                  .join(t('quests.or'));
                return (
                  <span key={req.taskId} className={done ? 'chip ok' : 'chip no'}>
                    {lookups.taskName(req.taskId)} ({statuses})
                  </span>
                );
              })}
              {task.traderRequirements.map((req) =>
                req.type === 'level' ? (
                  <span
                    key={`${req.traderId}-${req.type}`}
                    className={finished || traderRequirementMet(req, traderLevels) ? 'chip ok' : 'chip no'}
                  >
                    {traderRequirement(req)}
                  </span>
                ) : (
                  <span key={`${req.traderId}-${req.type}`} className="chip un" title={t('quests.notTracked')}>
                    {traderRequirement(req)}
                  </span>
                ),
              )}
              {task.progress.map((req, index) => (
                <span key={`p${index}`} className="chip un" title={t('quests.progressTitle')}>
                  {progressRequirement(req)}
                </span>
              ))}
              {task.keys.flatMap((group) =>
                group.keys.map((key) => {
                  const map = lookups.mapName(group.mapId);
                  return (
                    <span
                      key={`${group.mapId}-${key.id}`}
                      className="chip key"
                      title={map ? t('quests.keyTitle', { map }) : t('quests.keyTitleAny')}
                    >
                      <KeyIcon />
                      {key.name}
                    </span>
                  );
                }),
              )}
            </div>
          </section>

          <section aria-label={t('quests.rewards')}>
            <h4>{t('quests.rewards')}</h4>
            <div className="cl">
              {!hasRewards && <span className="chip">{t('quests.noRewards')}</span>}
              {r.xp > 0 && <span className="chip xp">{t('quests.rewardXp', { xp: format.number(r.xp) })}</span>}
              {r.standing.map((s) => (
                <span key={s.traderId} className="chip rw">
                  {lookups.traderName(s.traderId)} {format.signed(s.value)}
                </span>
              ))}
              {r.items.map((i) => (
                <span key={i.item.id} className="chip rw">
                  {t('quests.rewardItem', { count: format.number(i.count), name: i.item.name })}
                </span>
              ))}
              {r.offers.map((o) => (
                <span key={`${o.traderId}-${o.item.id}`} className="chip rw">
                  {t('quests.rewardOffer', { item: o.item.name, trader: lookups.traderName(o.traderId), level: o.level })}
                </span>
              ))}
              {r.skills.map((s) => (
                <span key={s.name} className="chip rw">
                  {t('quests.rewardSkill', { name: s.name, level: format.number(s.level) })}
                </span>
              ))}
              {r.traders.map((tr) => (
                <span key={tr.id} className="chip rw">
                  {t('quests.rewardTrader', { trader: tr.name })}
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>

      <div className="qs">
        <span className={`pill ${STATUS_CLASS[state.status]}`}>{t(`quests.statusPill.${state.status}`)}</span>
        {finished ? (
          <button type="button" className="btn sm" onClick={() => onMark(null)}>
            {t('quests.undo')}
          </button>
        ) : (
          <>
            <button type="button" className="btn sm pri" onClick={() => onMark('done')}>
              {t('quests.markDone')}
            </button>
            {lockedByTasks && (
              <button type="button" className="btn sm" onClick={onMarkChain}>
                {t('quests.markDoneChain')}
              </button>
            )}
            <button type="button" className="lnk" onClick={() => onMark('failed')}>
              {t('quests.markFailed')}
            </button>
          </>
        )}
        {task.wiki && (
          <a className="lnk" href={task.wiki} target="_blank" rel="noreferrer">
            {t('quests.wiki')}
          </a>
        )}
      </div>
    </article>
  );
}
