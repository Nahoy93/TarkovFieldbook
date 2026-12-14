/** The chosen quest: objectives to tick, what to bring, requirements, rewards, what it opens, pictures and builds. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { markChain, setStarted, setTaskMark } from '../app/actions.ts';
import { Ico, objectiveIcon, objectiveKind } from '../app/icons.tsx';
import { isActive } from '../app/model.ts';
import { go, href } from '../app/route.ts';
import { reasonText } from '../app/text.ts';
import { Av, Chk, Fir, ItemIcon, Status, useUI } from '../app/ui.tsx';
import { wikiThumb } from '../data/pictures.ts';
import type { ItemRef, Task } from '../data/types.ts';
import { checkable, isChosenAway, previousNote, traderRequirementMet } from '../domain/quests.ts';
import { num, useFormat } from '../format.ts';
import { useStore } from '../state/store.ts';
import WeaponBuilds from './WeaponBuilds.tsx';

/** "6 h", "10–15 min": a wait in minutes, in hours when it is whole hours. */
const waitText = ({ min, max }: { min: number; max?: number }) => {
  const hours = min % 60 === 0 && (max ?? min) % 60 === 0;
  const n = (minutes: number) => (hours ? minutes / 60 : minutes);
  return `${n(min)}${max === undefined ? '' : `–${n(max)}`} ${hours ? 'h' : 'min'}`;
};

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function QuestDetail({ task }: { task: Task }) {
  const { t } = useTranslation();
  const format = useFormat();
  const m = useM();
  const p = m.profile;
  const toggle = useStore((s) => s.toggleObjective);
  const setUI = useUI((s) => s.set);
  const s = m.states.get(task.id)!;
  const trader = m.trader.get(task.traderId);
  const ll = p.traders[task.traderId] ?? 1;
  const done = s.status === 'done';
  const finished = done || s.status === 'failed';
  const started = m.started.has(task.id);
  const maps = new Set<string>([...(task.mapId ? [task.mapId] : []), ...task.objectives.flatMap((o) => o.mapIds)]);
  const pins = m.b.maps.pins[task.id] ?? [];
  const mapForPins = task.mapId ?? pins[0]?.mapId ?? [...maps][0];
  const pictures = m.b.maps.pictures[task.id] ?? [];
  const objectives = task.objectives;
  const ticked = objectives.filter((o) => !o.optional && p.objectives[o.id]).length;
  const required = objectives.filter((o) => !o.optional).length;
  const opens = (m.unlocks.get(task.id) ?? []).map((id) => m.task.get(id)).filter((x): x is Task => !!x);
  const events = m.taskEvents.get(task.id) ?? [];
  const seasonal = (task.notes ?? []).filter((n) => n.kind === 'seasonalChange');
  const conditions = (task.notes ?? []).filter((n) => n.kind !== 'seasonalChange');

  // What to bring: keys, markers and items to plant.
  const bring = new Map<string, { item: ItemRef; count: number; why: string }>();
  for (const g of task.keys) {
    for (const k of g.keys) bring.set(k.id, { item: k, count: 1, why: g.mapId ? t('detail.keyOn', { map: m.mapName(g.mapId) }) : t('detail.key') });
  }
  for (const o of objectives) {
    if (o.markerItem) bring.set(o.markerItem.id, { item: o.markerItem, count: 1, why: t('detail.toMark') });
    if (o.type === 'plantItem') for (const i of o.items ?? []) bring.set(i.id, { item: i, count: o.count ?? 1, why: t('detail.toPlant') });
  }

  const r = task.rewards;
  const hasRewards = r.xp > 0 || r.standing.length || r.items.length || r.offers.length || r.skills.length || r.traders.length || r.other?.length;
  const stateChip = done ? 'ok' : s.status === 'available' ? 'ac' : s.status === 'maybe' ? 'info' : s.status === 'failed' ? 'bad' : '';

  return (
    <aside className="detail" aria-label={task.name}>
      <div className="dhead">
        <button type="button" className="btn ghost sm back onlym" onClick={() => go('quests')}>
          <Ico n="left" className="sm" />
          {t('detail.allQuests')}
        </button>
        <div className="who">
          <Av trader={trader} />
          <span>
            {trader?.name} · {t('detail.youHave', { level: ll })}
            {task.tier ? ` · ${t('detail.tier', { level: task.tier })}` : ''}
          </span>
          <span className="grow" style={{ flex: 1 }} />
          <button type="button" className="btn ghost ic sm onlyd" onClick={() => go('quests')} aria-label={t('common.close')}>
            <Ico n="close" className="sm" />
          </button>
        </div>
        <h2>{task.name}</h2>
        <div className="meta">
          <span className={`chip ${stateChip}`}>
            <Status s={s.status} />
          </span>
          {started && (
            <span className="chip ac">
              <Ico n="play" />
              {t('status.started')}
            </span>
          )}
          {[...maps].map((id) => (
            <a key={id} className="chip out" href={href('map', id)}>
              <Ico n="pin" />
              {m.mapName(id)}
            </a>
          ))}
          {!maps.size && (
            <span className="chip out">
              <Ico n="pin" />
              {t('quests.anyMap')}
            </span>
          )}
          {task.minLevel > 1 && <span className={`chip ${task.minLevel > p.level ? 'bad' : 'out'}`}>{t('detail.levelPlus', { level: task.minLevel })}</span>}
          {task.faction !== 'any' && <span className="chip warn">{t('quests.factionOnly', { faction: task.faction.toUpperCase() })}</span>}
          {task.kappa && (
            <span className="chip warn">
              <Ico n="star" />
              Kappa
            </span>
          )}
          {task.lightkeeper && (
            <span className="chip info">
              <Ico n="beacon" />
              Lightkeeper
            </span>
          )}
          {events.map((e) => (
            <span key={e.id} className="chip ev">
              <Ico n="sparkle" />
              {e.name}
            </span>
          ))}
          {task.wiki && (
            <a className="chip out" href={task.wiki} target="_blank" rel="noreferrer" title={t('quests.wikiTitle')}>
              {t('common.wiki')}
              <Ico n="external" />
            </a>
          )}
        </div>
        <div className="acts">
          {done ? (
            <button type="button" className="btn ok" onClick={() => setTaskMark(m, task.id, null)} title={t('detail.undoTitle')}>
              <Ico n="check" />
              {t('status.done')}
            </button>
          ) : s.status === 'locked' && !isChosenAway(s) ? (
            <button type="button" className="btn pri" onClick={() => markChain(m, task.id)} title={t('detail.chainTitle')}>
              <Ico n="check" />
              {t('detail.alreadyDone')}
            </button>
          ) : s.status !== 'failed' ? (
            <button type="button" className="btn pri" onClick={() => setTaskMark(m, task.id, 'done')}>
              <Ico n="check" />
              {t('quests.markDone')}
            </button>
          ) : null}
          {!finished && !isChosenAway(s) && (isActive(s) || started) && (
            <button
              type="button"
              className="btn tog"
              aria-pressed={started}
              onClick={() => setStarted(m, task.id, !started)}
              title={started ? t('detail.startedTitle') : t('detail.startTitle')}
            >
              <Ico n={started ? 'check' : 'play'} />
              {t('status.started')}
            </button>
          )}
          {!finished && s.status !== 'locked' && (
            <button type="button" className="btn ghost" onClick={() => setTaskMark(m, task.id, 'failed')}>
              {t('quests.markFailed')}
            </button>
          )}
          {s.status === 'failed' && (
            <button type="button" className="btn ghost" onClick={() => setTaskMark(m, task.id, null)}>
              <Ico n="undo" />
              {t('detail.reset')}
            </button>
          )}
          {mapForPins && (
            <a className="btn" href={href('map', mapForPins)} onClick={() => setUI({ focus: task.id })}>
              <Ico n="map" />
              {t('detail.map')}
            </a>
          )}
        </div>
      </div>

      <div className="dbody">
        {s.status === 'locked' && !isChosenAway(s) && (
          <section className="dsec">
            <div className="lbl">{t('detail.whyLocked')}</div>
            <div className="reqs">
              {s.reasons.map((reason, i) => (
                <div className="req no" key={i}>
                  <span className="ri">
                    <Ico n="lock" />
                  </span>
                  <span className="grow">
                    {reason.kind === 'task' ? (
                      <a className="lnk" href={href('quests', reason.taskId)}>
                        {reasonText(t, m, reason)}
                      </a>
                    ) : (
                      reasonText(t, m, reason)
                    )}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
        {s.status === 'maybe' && (
          <section className="dsec">
            <div className="maybebox">
              <b>{t('status.maybe')}</b>
              <span>{t('detail.maybe')}</span>
              {s.reasons.map((reason, i) => (
                <span key={i}>· {reasonText(t, m, reason)}</span>
              ))}
            </div>
          </section>
        )}
        {isChosenAway(s) && (
          <section className="dsec">
            <div className="warnbox">
              <Ico n="alert" />
              <span>{t('detail.chosenAway', { quests: s.reasons.map((reason) => reasonText(t, m, reason)).join(', ') })}</span>
            </div>
          </section>
        )}

        <section className="dsec">
          <div className="lbl">
            {t('quests.objectives')}
            <span className="grow" />
            {required > 0 && !finished && (
              <span className="mut" style={{ textTransform: 'none', letterSpacing: 0 }}>
                {t('detail.ticked', { ticked, total: required })}
              </span>
            )}
          </div>
          <ul className="objs" lang="en">
            {objectives.map((o) => {
              const on = done || !!p.objectives[o.id];
              const otherMaps = o.mapIds.filter((id) => id !== task.mapId);
              return (
                <li className={`obj${on ? ' done' : ''}`} key={o.id}>
                  <Chk on={on} disabled={finished} onChange={() => toggle(o.id)} label={on ? t('detail.ticked1') : t('detail.tick')} />
                  <span className="oi" title={t(`objective.${objectiveKind(o.type)}`)}>
                    <Ico n={objectiveIcon(o.type)} />
                  </span>
                  <div className="tx">
                    {o.description}
                    {o.optional && <span className="opt">{t('quests.optional')}</span>}
                    {o.foundInRaid && !o.items?.length && <Fir />}
                    {(o.items?.length || o.questItem || otherMaps.length > 0) && (
                      <div className="objitems">
                        {(o.items ?? []).slice(0, 6).map((i) => (
                          <a key={i.id} className="chip" href={href('items', i.id)} title={t('detail.keepOrSell')}>
                            <ItemIcon item={i} size={22} />
                            {o.count && o.count > 1 ? `${num(o.count)} × ` : ''}
                            {i.shortName ?? i.name}
                            {o.foundInRaid && <Fir />}
                          </a>
                        ))}
                        {(o.items?.length ?? 0) > 6 && <span className="chip">{t('detail.moreItems', { count: o.items!.length - 6 })}</span>}
                        {o.questItem && (
                          <span className="chip info" title={t('detail.questItem')}>
                            <ItemIcon item={o.questItem} size={22} />
                            {o.questItem.name}
                          </span>
                        )}
                        {otherMaps.map((id) => (
                          <a key={id} className="chip out" href={href('map', id)}>
                            <Ico n="pin" />
                            {m.mapName(id)}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {seasonal.map((n) => (
            <p key={n.text} className="note">
              <Ico n="info" className="sm" />
              <span>
                <b>{t('wiki.seasonal')}</b> <span lang="en">{sentence(n.text)}</span>
              </span>
            </p>
          ))}
        </section>

        {bring.size > 0 && (
          <section className="dsec">
            <div className="lbl">{t('detail.bring')}</div>
            <div className="bringlist">
              {[...bring.values()].map(({ item, count, why }) => (
                <div className="bringitem" key={item.id}>
                  <ItemIcon item={item} size={30} />
                  <span className="grow">
                    {item.name}
                    <small>{why}</small>
                  </span>
                  {count > 1 && <span className="x">×{count}</span>}
                </div>
              ))}
            </div>
          </section>
        )}

        {task.weaponBuilds && task.weaponBuilds.length > 0 && <WeaponBuilds builds={task.weaponBuilds} />}

        {pictures.length > 0 && (
          <section className="dsec">
            <div className="lbl">{t('map.pictures', { count: pictures.length })}</div>
            <div className="gal">
              {pictures.map((x) => (
                <figure key={x.url}>
                  <button
                    type="button"
                    onClick={() => setUI({ lightbox: { src: wikiThumb(x.url, 1600), caption: x.caption } })}
                    aria-label={x.caption ?? t('map.showPicture')}
                  >
                    <img src={wikiThumb(x.url, 480)} alt={x.caption ?? ''} loading="lazy" />
                  </button>
                  {x.caption && <figcaption lang="en">{x.caption}</figcaption>}
                </figure>
              ))}
            </div>
          </section>
        )}

        <section className="dsec" aria-label={t('quests.requirements')}>
          <div className="lbl">{t('quests.requirements')}</div>
          <div className="reqs">
            <Req ok={finished || p.level >= task.minLevel}>{t('quests.reqLevel', { level: Math.max(1, task.minLevel) })}</Req>
            {task.requires.map((req) => {
              const met = finished || !s.reasons.some((x) => x.kind === 'task' && x.taskId === req.taskId);
              const statuses = req.status
                .map((st) => (st === 'complete' || st === 'failed' || st === 'active' ? t(`quests.reqStatus.${st}`) : st))
                .join(t('quests.or'));
              return (
                <Req ok={met} key={req.taskId}>
                  <a className="lnk" href={href('quests', req.taskId)}>
                    {m.taskName(req.taskId)}
                  </a>{' '}
                  <span className="why">
                    ({statuses}
                    {req.delay && `, ${t('detail.after', { time: waitText(req.delay) })}`})
                  </span>
                </Req>
              );
            })}
            {task.traderRequirements.map((req) => {
              const values = { trader: m.traderName(req.traderId), value: format.number(req.value), compare: req.compare, type: req.type };
              const text =
                req.type === 'level'
                  ? t('quests.traderReq.level', values)
                  : req.type === 'reputation'
                    ? t('quests.traderReq.reputation', values)
                    : t('quests.traderReq.other', values);
              return req.type === 'level' ? (
                <Req ok={finished || traderRequirementMet(req, p.traders)} key={`${req.traderId}-${req.type}`}>
                  {text}
                </Req>
              ) : (
                <Req ok={undefined} key={`${req.traderId}-${req.type}`} title={t('quests.notTracked')}>
                  {text}
                </Req>
              );
            })}
            {task.progress.map((req, i) => {
              if (checkable(req)) {
                const { traderId, level } = req.tier;
                const met = finished || !s.reasons.some((x) => x.kind === 'tier' && x.traderId === traderId && x.level === level);
                return (
                  <Req ok={met} key={`p${i}`} title={t('quests.tierTitle')}>
                    {t('quests.tierReq', { level, trader: m.traderName(traderId), done: Math.min(m.tierDone(traderId, level), req.value), needed: req.value })}
                  </Req>
                );
              }
              const name = m.traderName(req.traderIds[0] ?? task.traderId);
              const text =
                req.type === 'globalVariable'
                  ? t('quests.progressReq.globalVariable', { trader: name })
                  : req.type === 'dialogue'
                    ? t('quests.progressReq.dialogue', { trader: name })
                    : t('quests.progressReq.other');
              return (
                <Req ok={undefined} key={`p${i}`} title={t('quests.progressTitle')}>
                  {text}
                </Req>
              );
            })}
            {conditions.map((n) => {
              const previous = previousNote(n, p.tasks);
              if (previous) {
                const text =
                  n.kind === 'previousAny'
                    ? t('quests.note.previousAny', { quests: (n.quests ?? [n.text]).join(t('quests.or')) })
                    : t('quests.note.previous', { quest: n.text });
                const known = previous !== 'unknown' || finished;
                return (
                  <Req ok={!known ? undefined : finished || previous === 'met'} key={`n-${n.kind}-${n.text}`} title={known ? undefined : t('quests.previousTitle')}>
                    {text}
                  </Req>
                );
              }
              return (
                <Req ok={undefined} key={`n-${n.kind}-${n.text}`} title={t('quests.noteTitle')} lang={n.kind === 'text' ? 'en' : undefined}>
                  {n.kind === 'edition' ? t('quests.note.edition', { edition: n.text }) : n.text}
                </Req>
              );
            })}
            {(task.exclusive?.length ?? 0) > 0 && (
              <Req ok={!finished && isChosenAway(s) ? false : undefined} title={t('quests.choiceTitle')}>
                {t('quests.choice', { quests: task.exclusive!.map((id) => m.taskName(id)).join(t('quests.or')) })}
              </Req>
            )}
          </div>
        </section>

        <section className="dsec" aria-label={t('quests.rewards')}>
          <div className="lbl">{t('quests.rewards')}</div>
          {!hasRewards && <p className="mut">{t('quests.noRewards')}</p>}
          {(r.xp > 0 || r.standing.length > 0) && (
            <div className="rewxp">
              {r.xp > 0 && (
                <div>
                  <b>{num(r.xp)}</b>
                  <span>XP</span>
                </div>
              )}
              {r.standing.map((x) => (
                <div key={x.traderId}>
                  <b>{format.signed(x.value)}</b>
                  <span>{m.traderName(x.traderId)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="rew">
            {r.items.map((x) => (
              <span className="chip" key={x.item.id}>
                <ItemIcon item={x.item} size={24} />
                {t('quests.rewardItem', { count: format.number(x.count), name: x.item.shortName ?? x.item.name })}
              </span>
            ))}
            {r.offers.map((o) => (
              <span className="chip info" key={`${o.traderId}-${o.item.id}`}>
                <ItemIcon item={o.item} size={24} />
                {t('quests.rewardOffer', { item: o.item.name, trader: m.traderName(o.traderId), level: o.level })}
              </span>
            ))}
            {r.skills.map((x) => (
              <span className="chip" key={x.name}>
                {t('quests.rewardSkill', { name: x.name, level: format.number(x.level) })}
              </span>
            ))}
            {r.traders.map((x) => (
              <span className="chip ac" key={x.id}>
                {t('quests.rewardTrader', { trader: x.name })}
              </span>
            ))}
            {(r.other ?? []).map((o) => (
              <span className="chip" key={o} lang="en">
                {o}
              </span>
            ))}
          </div>
        </section>

        {opens.length > 0 && (
          <section className="dsec">
            <div className="lbl">{t('detail.opens')}</div>
            <div className="chain">
              {opens.map((x) => (
                <a key={x.id} href={href('quests', x.id)}>
                  <Av trader={m.trader.get(x.traderId)} />
                  <span className="grow">{x.name}</span>
                  <Status s={m.states.get(x.id)?.status ?? 'locked'} />
                  <Ico n="right" className="sm" />
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}

function Req({ ok, children, title, lang }: { ok: boolean | undefined; children: ReactNode; title?: string; lang?: string }) {
  return (
    <div className={`req ${ok === true ? 'ok' : ok === false ? 'no' : 'un'}`} title={title}>
      <span className="ri">
        <Ico n={ok === true ? 'check' : ok === false ? 'close' : 'info'} />
      </span>
      <span className="grow" lang={lang}>
        {children}
      </span>
    </div>
  );
}
