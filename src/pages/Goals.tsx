/**
 * Kappa and Lightkeeper: what each still needs in one place. The quests (with everything they need
 * done first), the level and loyalty levels, what the app cannot check, and the items to hand over,
 * with what the player already has.
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { setTaskMark } from '../app/actions.ts';
import { showQuests } from '../app/filters.ts';
import { Ico } from '../app/icons.tsx';
import { isGoal, planFor, type Goal } from '../app/model.ts';
import NeedRow from '../app/NeedRow.tsx';
import { href, replace } from '../app/route.ts';
import { tabPanel } from '../app/tabs.ts';
import { reasonText } from '../app/text.ts';
import { Av, Chk, Ring, Status, Step, Tabs, useUI } from '../app/ui.tsx';
import { needTotals } from '../domain/items.ts';
import { isChosenAway } from '../domain/quests.ts';
import { num } from '../format.ts';
import { useStore } from '../state/store.ts';

const NAME: Record<Goal, string> = { kappa: 'Kappa', lightkeeper: 'Lightkeeper' };

export default function Goals({ id }: { id?: string }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const goal: Goal = isGoal(id) ? id : 'kappa';
  const plan = useMemo(() => planFor(m, goal), [m, goal]);
  const setTraderLevel = useStore((s) => s.setTraderLevel);
  const setUI = useUI((s) => s.set);
  const name = NAME[goal];
  const items = needTotals(plan.items, p.items);
  const levelOk = !plan.level || p.level >= plan.level.need;
  const tradersOk = plan.traders.filter((r) => (p.traders[r.traderId] ?? 1) >= r.need).length;
  const met = levelOk && tradersOk === plan.traders.length;

  return (
    <div className="page goals">
      <Tabs
        id="goal"
        className="seg tabs lg"
        label={t('goals.choose')}
        value={goal}
        onChange={(g) => replace('goals', g)}
        options={[
          { id: 'kappa', label: <><Ico n="star" className="sm" /> Kappa</> },
          { id: 'lightkeeper', label: <><Ico n="beacon" className="sm" /> Lightkeeper</> },
        ]}
      />
      <div {...tabPanel('goal', goal)}>
        <div className="ph ghero">
          <Ring p={plan.chain.length ? plan.done / plan.chain.length : 1} color={goal === 'kappa' ? 'var(--warn)' : 'var(--info)'}>
            {plan.done}/{plan.chain.length}
          </Ring>
          <div className="grow">
            <h2>{plan.left.length ? t('goals.title', { goal: name }) : t('goals.reached', { goal: name })}</h2>
            <p>{t(`goals.intro.${goal}`)}</p>
          </div>
          <button type="button" className="btn" onClick={() => showQuests(goal === 'kappa' ? { kappa: true } : { lk: true })}>
            <Ico n="quests" />
            {t('goals.inList')}
          </button>
        </div>

        <div className="ov">
          <div className="col">
            <section className="card">
              <header>
                <h3>{t('goals.needs')}</h3>
                <span className="grow" />
                <span className={`chip ${met ? 'ok' : 'warn'}`}>{met ? t('goals.allMet') : t('goals.notMet')}</span>
              </header>
              <div className="bd">
                <ul className="greqs">
                  <li className={levelOk ? 'ok' : 'no'}>
                    <Ico n={levelOk ? 'check' : 'lock'} />
                    <span className="grow">
                      <b>{t('goals.level', { level: plan.level?.need ?? 1 })}</b>
                      <small>
                        {plan.level?.trader
                          ? t('goals.levelByTrader', { trader: m.traderName(plan.level.trader.id), ll: plan.level.trader.level, level: plan.level.need })
                          : plan.level
                            ? t('goals.levelByQuest', { quest: m.taskName(plan.level.taskId) })
                            : t('goals.noLevel')}
                      </small>
                    </span>
                    <button type="button" className="btn sm" onClick={() => setUI({ sheet: 'profile' })} title={t('goals.changeLevel')}>
                      {t('goals.youHave', { level: p.level })}
                    </button>
                  </li>
                  {plan.traders.map((r) => {
                    const trader = m.trader.get(r.traderId);
                    const have = p.traders[r.traderId] ?? 1;
                    const ok = have >= r.need;
                    return (
                      <li key={r.traderId} className={ok ? 'ok' : 'no'}>
                        <Av trader={trader} />
                        <span className="grow">
                          <b>{t('goals.loyalty', { trader: m.traderName(r.traderId), level: r.need })}</b>
                          <small>{t('goals.forQuest', { quest: m.taskName(r.taskId) })}</small>
                        </span>
                        <span className="trll">
                          LL
                          <Step
                            sm
                            value={have}
                            min={1}
                            max={Math.max(trader?.levels.length ?? 1, r.need)}
                            onChange={(n) => setTraderLevel(r.traderId, n)}
                            label={t('quests.traderLevel', { trader: m.traderName(r.traderId) })}
                          />
                        </span>
                      </li>
                    );
                  })}
                  {plan.unchecked.map((r) => (
                    <li key={`${r.traderId}-${r.type}`} className="info">
                      <Ico n="info" />
                      <span className="grow">
                        <b>
                          {r.type === 'reputation'
                            ? t('goals.reputation', { trader: m.traderName(r.traderId), value: r.value })
                            : t('goals.otherReq', { trader: m.traderName(r.traderId), type: r.type, value: r.value })}
                        </b>
                        <small>{t('goals.notTracked')}</small>
                      </span>
                    </li>
                  ))}
                  {plan.notes.map((n) => (
                    <li key={n.text} className="info">
                      <Ico n="info" />
                      <span className="grow">
                        <b lang="en">{n.text}</b>
                        <small>{t('goals.forQuest', { quest: m.taskName(n.taskId) })}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="card">
              <header>
                <h3>{t('goals.quests')}</h3>
                <span className="grow" />
                <span className="mut small">{t('goals.questsDone', { done: plan.done, total: plan.chain.length })}</span>
              </header>
              <div className="bd tight">
                {!plan.left.length && <p className="mut">{t('goals.questsAllDone')}</p>}
                <ul className="glist">
                  {plan.left.map((task) => {
                    const s = m.states.get(task.id)!;
                    const why = s.status === 'locked' && !isChosenAway(s) ? s.reasons[0] : undefined;
                    return (
                      <li key={task.id}>
                        <Chk on={false} label={t('quests.markDoneOf', { quest: task.name })} onChange={() => setTaskMark(m, task.id, 'done')} />
                        <Av trader={m.trader.get(task.traderId)} />
                        <span className="grow">
                          <a className="nm lnk" href={href('quests', task.id)}>
                            {task.name}
                          </a>
                          <small>
                            {m.started.has(task.id) ? t('status.started') : <Status s={s.status} />}
                            {why && ` · ${reasonText(t, m, why)}${s.reasons.length > 1 ? ` +${s.reasons.length - 1}` : ''}`}
                          </small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          </div>

          <div className="col">
            <section className="card">
              <header>
                <h3>{t('goals.items')}</h3>
                <span className="grow" />
                {items.total > 0 && <span className="mut small">{t('goals.itemsHave', { have: num(items.total - items.missing), total: num(items.total) })}</span>}
              </header>
              <div className="bd tight">
                {!plan.items.length && <p className="mut">{t('goals.noItems')}</p>}
                {plan.items.map((n) => (
                  <NeedRow
                    key={n.key}
                    need={n}
                    sub={[...new Set(n.sources.map((s) => (s.kind === 'task' ? m.taskName(s.taskId) : '')))].filter(Boolean).join(' · ')}
                  />
                ))}
                {plan.items.length > 0 && <p className="note">{t('hideout.countNote')}</p>}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
