import { useTranslation } from 'react-i18next';
import { CheckIcon, CrossIcon, ExternalIcon, KeyIcon, LockIcon } from '../components/controls.tsx';
import { SeasonalNotes } from '../components/wiki.tsx';
import type { Lookups } from '../data/useGameData.ts';
import type { GameEvent, ProgressRequirement, Task, TaskRequirement, TraderRequirement, WikiNote } from '../data/types.ts';
import { checkable, isChosenAway, previousNote, traderRequirementMet, type TaskMark, type TaskState } from '../domain/quests.ts';
import type { Format } from '../format.ts';
import { WeaponBuilds } from './WeaponBuilds.tsx';

interface Props {
  task: Task;
  state: TaskState;
  level: number;
  traderLevels: Record<string, number>;
  marks: Record<string, TaskMark>;
  /** The running events the quest belongs to. */
  events: GameEvent[];
  /** Completed quests of a trader's loyalty tier, what the unlock counters count. */
  tierDone: (traderId: string, level: number) => number;
  lookups: Lookups;
  format: Format;
  onMark: (mark: TaskMark | null) => void;
  onMarkChain: () => void;
}

/** Wiki notes that are conditions, shown with the requirements. */
const isCondition = (note: WikiNote) => note.kind !== 'seasonalChange';

const STATUS_CLASS = { available: 'p-avail', maybe: 'p-maybe', locked: 'p-locked', done: 'p-done', failed: 'p-failed' } as const;

/** The mark in front of the status: a dot for open quests, a lock, a tick or a cross. */
function StatusIcon({ status }: { status: TaskState['status'] }) {
  if (status === 'locked') return <LockIcon />;
  if (status === 'done') return <CheckIcon />;
  if (status === 'failed') return <CrossIcon />;
  return <span className="dot" aria-hidden="true" />;
}

/** "6 h", "10–15 min": a wait in minutes, in hours when it is whole hours. */
const waitText = ({ min, max }: { min: number; max?: number }) => {
  const hours = min % 60 === 0 && (max ?? min) % 60 === 0;
  const n = (minutes: number) => (hours ? minutes / 60 : minutes);
  return `${n(min)}${max === undefined ? '' : `–${n(max)}`} ${hours ? 'h' : 'min'}`;
};

export function QuestCard({ task, state, level, traderLevels, marks, events, tierDone, lookups, format, onMark, onMarkChain }: Props) {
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

  const progressRequirement = (req: ProgressRequirement, index: number) => {
    if (checkable(req)) {
      const { traderId, level: tier } = req.tier;
      const met = finished || !state.reasons.some((r) => r.kind === 'tier' && r.traderId === traderId && r.level === tier);
      const values = {
        level: tier,
        trader: lookups.traderName(traderId),
        done: Math.min(tierDone(traderId, tier), req.value),
        needed: req.value,
      };
      return (
        <span key={`p${index}`} className={met ? 'chip ok' : 'chip no'} title={t('quests.tierTitle')}>
          {t('quests.tierReq', values)}
        </span>
      );
    }
    const trader = lookups.traderName(req.traderIds[0] ?? task.traderId);
    let text = t('quests.progressReq.other');
    if (req.type === 'globalVariable') text = t('quests.progressReq.globalVariable', { trader });
    if (req.type === 'dialogue') text = t('quests.progressReq.dialogue', { trader });
    return (
      <span key={`p${index}`} className="chip un" title={t('quests.progressTitle')}>
        {text}
      </span>
    );
  };

  const noteChip = (note: WikiNote) => {
    const previous = previousNote(note, marks);
    if (previous) {
      const text =
        note.kind === 'previousAny'
          ? t('quests.note.previousAny', { quests: (note.quests ?? [note.text]).join(t('quests.or')) })
          : t('quests.note.previous', { quest: note.text });
      const known = previous !== 'unknown' || finished;
      return (
        <span
          key={`n-${note.kind}-${note.text}`}
          className={!known ? 'chip un' : finished || previous === 'met' ? 'chip ok' : 'chip no'}
          title={known ? undefined : t('quests.previousTitle')}
        >
          {text}
        </span>
      );
    }
    const text = note.kind === 'edition' ? t('quests.note.edition', { edition: note.text }) : note.text;
    return (
      <span key={`n-${note.kind}-${note.text}`} className="chip un" title={t('quests.noteTitle')} lang={note.kind === 'text' ? 'en' : undefined}>
        {text}
      </span>
    );
  };

  const r = task.rewards;
  const conditions = (task.notes ?? []).filter(isCondition);
  const exclusive = task.exclusive ?? [];
  const hasRewards =
    r.xp > 0 || r.standing.length || r.items.length || r.offers.length || r.skills.length || r.traders.length || r.other?.length;
  const hasRequirements =
    task.minLevel > 1 ||
    task.requires.length ||
    task.traderRequirements.length ||
    task.progress.length ||
    task.keys.length ||
    conditions.length ||
    exclusive.length;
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
          {events.map((event) => (
            <span key={event.id} className="tg ev">
              {event.name}
            </span>
          ))}
        </div>

        {task.objectives.length > 0 && (
          <ul className="qo" aria-label={t('quests.objectives')} lang="en">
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
        <SeasonalNotes notes={task.notes} />
        {task.weaponBuilds && task.weaponBuilds.length > 0 && (
          <WeaponBuilds builds={task.weaponBuilds} traderName={lookups.traderName} format={format} />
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
                const wait = req.delay && waitText(req.delay);
                return (
                  <span key={req.taskId} className={done ? 'chip ok' : 'chip no'} title={wait ? t('quests.delayTitle', { time: wait }) : undefined}>
                    {lookups.taskName(req.taskId)} ({statuses}
                    {wait && `, +${wait}`})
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
              {task.progress.map(progressRequirement)}
              {conditions.map(noteChip)}
              {exclusive.length > 0 && (
                <span className={!finished && isChosenAway(state) ? 'chip no' : 'chip'} title={t('quests.choiceTitle')}>
                  {t('quests.choice', { quests: exclusive.map(lookups.taskName).join(t('quests.or')) })}
                </span>
              )}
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
              {r.other?.map((line) => (
                <span key={line} className="chip rw" lang="en">
                  {line}
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>

      <div className="qs">
        <span className={`pill ${STATUS_CLASS[state.status]}`}>
          <StatusIcon status={state.status} />
          {t(`quests.statusPill.${state.status}`)}
        </span>
        {finished ? (
          <button type="button" className="btn sm" onClick={() => onMark(null)}>
            {t('quests.undo')}
          </button>
        ) : (
          <>
            <button type="button" className="btn sm pri" onClick={() => onMark('done')}>
              <CheckIcon />
              {t('quests.markDone')}
            </button>
            {lockedByTasks && (
              <button type="button" className="btn sm" onClick={onMarkChain}>
                {t('quests.markDoneChain')}
              </button>
            )}
            <button type="button" className="btn sm fail" onClick={() => onMark('failed')}>
              <CrossIcon />
              {t('quests.markFailed')}
            </button>
          </>
        )}
        {task.wiki && (
          <a className="lnk wk" href={task.wiki} target="_blank" rel="noreferrer" title={t('quests.wikiTitle')}>
            {t('quests.wiki')}
            <ExternalIcon />
          </a>
        )}
      </div>
    </article>
  );
}
