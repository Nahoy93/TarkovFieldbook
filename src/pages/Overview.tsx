/**
 * Overview: what to do in the next raid. The map with the most open quests first, with its quests
 * on the map picture and what to bring; then progress, what is close to opening, the traders, the
 * hideout and the events that run now.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { BACKUP_DAYS, backupDue, downloadBackup, savedState, snoozeBackup } from '../app/backup.ts';
import ChangeList from '../app/ChangeList.tsx';
import { FriendDots } from '../app/FriendDots.tsx';
import { TimerText } from '../app/Countdown.tsx';
import { markChangesSeen, unseenChanges } from '../app/changes.ts';
import { ALL_EVENTS, showQuests, useHideoutFilter, useQuestFilters } from '../app/filters.ts';
import { Ico, type IconName } from '../app/icons.tsx';
import type { MapInfo } from '../app/model.ts';
import { go, href } from '../app/route.ts';
import { nearUnlocks, reasonText } from '../app/text.ts';
import { Av, Bar, ItemIcon, Ring, useUI } from '../app/ui.tsx';
import { wikiThumb } from '../data/pictures.ts';
import { daysLeft, localDay } from '../domain/events.ts';
import { num } from '../format.ts';
import { pinDone } from '../map/quests.ts';
import { parseTimerKey } from '../state/profile.ts';
import { useStore } from '../state/store.ts';
import { friendColor, sharedByMap, useFriendQuests } from '../sync/friends.ts';


export default function Overview() {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const setUI = useUI((s) => s.set);
  const withQuests = m.maps.filter((x) => x.quests.length);
  const [pick, setPick] = useState<string | null>(null);
  const hero = withQuests.find((x) => x.map.id === pick) ?? withQuests[0];
  const near = nearUnlocks(m).slice(0, 6);
  const ready = m.stations.filter((s) => s.status === 'ready');
  const almost = m.stations.filter((s) => s.status === 'items' && s.missingItems <= 4).slice(0, 4);
  // What counts down in the hideout, soonest first.
  const timers = Object.entries(p.timers)
    .flatMap(([key, timer]) => {
      const at = parseTimerKey(key);
      return at ? [{ key, timer, ...at }] : [];
    })
    .sort((a, b) => a.timer.doneAt.localeCompare(b.timer.doneAt));
  const [hour] = useState(() => new Date().getHours());
  const hello = hour < 5 ? 'night' : hour < 10 ? 'morning' : hour < 18 ? 'day' : 'evening';
  const who = p.faction ? p.faction.toUpperCase() : 'PMC';

  return (
    <div className="page">
      <div className="hello">
        <div className="hi">
          <h2>{t(`overview.hello.${hello}`, { who, level: p.level })}</h2>
          <p>
            {t('overview.summary', { quests: t('overview.questCount', { count: m.counts.todo }), maps: t('overview.mapCount', { count: withQuests.length }) })}{' '}
            {ready.length > 0 && t('overview.canBuild', { count: ready.length })}
          </p>
        </div>
        {p.source === 'demo' && (
          <button type="button" className="chip warn" onClick={() => setUI({ sheet: 'profile' })} title={t('overview.demoTitle')}>
            <Ico n="info" />
            {t('overview.demo')}
          </button>
        )}
        <button type="button" className="btn" onClick={() => setUI({ sheet: 'import' })}>
          <Ico n="download" />
          {t('overview.fromGame')}
        </button>
      </div>

      <BackupNudge />
      <ChangesNudge />

      <div className="ov">
        <div className="col">
          {hero ? <Hero info={hero} best={hero === withQuests[0]} /> : <EmptyHero />}

          {withQuests.length > 1 && (
            <section className="card">
              <header>
                <h3>{t('overview.mapsTitle')}</h3>
                <span className="grow" />
                <span className="mut" style={{ fontSize: 13.5 }}>
                  {t('overview.mapsHint')}
                </span>
              </header>
              <div className="bd">
                <div className="mapsrank">
                  {withQuests.map((x) => (
                    <button type="button" key={x.map.id} className="mrank" aria-pressed={x === hero} onClick={() => setPick(x.map.id)}>
                      <span className="mt">
                        <b>{x.map.name}</b>
                        <em>{x.quests.length}</em>
                      </span>
                      <span>
                        {x.worth.started > 0 && `${t('overview.whyStarted', { count: x.worth.started })} · `}
                        {t('overview.objectivesLeft', { count: x.open })}
                      </span>
                      <Bar p={x.worth.score / withQuests[0].worth.score} />
                    </button>
                  ))}
                </div>
                <p className="mut small">{t('overview.whyHint')}</p>
              </div>
            </section>
          )}

          {hero && hero.bring.length > 0 && (
            <section className="card">
              <header>
                <h3>{t('overview.bringTo', { map: hero.map.name })}</h3>
                <span className="grow" />
                <span className="mut" style={{ fontSize: 13.5 }}>
                  {t('overview.bringHint')}
                </span>
              </header>
              <div className="bd">
                <div className="bringlist">
                  {hero.bring.map(({ item, count }) => (
                    <div className="bringitem" key={item.id}>
                      <ItemIcon item={item} size={30} />
                      <span className="grow">{item.name}</span>
                      {count > 1 && <span className="x">×{count}</span>}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          <Friends />
        </div>

        <div className="col">
          <section className="card">
            <header>
              <h3>{t('overview.progress')}</h3>
            </header>
            <div className="bd">
              <div className="stats">
                <Stat label={t('overview.questsDone')} done={m.counts.done} total={m.tasks.length} onClick={() => showQuests({})} />
                <Stat label="Kappa" done={m.kappa.done} total={m.kappa.total} color="var(--warn)" onClick={() => showQuests({ kappa: true })} />
                <Stat label="Lightkeeper" done={m.lightkeeper.done} total={m.lightkeeper.total} color="var(--info)" onClick={() => showQuests({ lk: true })} />
                <Stat
                  label={t('overview.hideoutLevels')}
                  done={m.hideoutLevels.built}
                  total={m.hideoutLevels.total}
                  color="var(--ok)"
                  onClick={() => {
                    useHideoutFilter.getState().set(ready.length ? 'ready' : null);
                    go('hideout');
                  }}
                />
              </div>
              <div className="goallinks">
                <a className="lnk" href={href('goals', 'kappa')}>
                  <Ico n="star" className="sm" />
                  {t('goals.open', { goal: 'Kappa' })}
                </a>
                <a className="lnk" href={href('goals', 'lightkeeper')}>
                  <Ico n="beacon" className="sm" />
                  {t('goals.open', { goal: 'Lightkeeper' })}
                </a>
              </div>
            </div>
          </section>

          <Events />

          {near.length > 0 && (
            <section className="card">
              <header>
                <h3>{t('overview.soon')}</h3>
              </header>
              <div className="bd tight">
                <ul className="soon">
                  {near.map((n) => {
                    const task = m.task.get(n.taskId)!;
                    return (
                      <li key={n.taskId}>
                        <Av trader={m.trader.get(task.traderId)} />
                        <div className="grow">
                          <a className="nm lnk" style={{ color: 'var(--tx)' }} href={href('quests', task.id)}>
                            {task.name}
                          </a>
                          <div className="why">{n.reasons.map((r) => reasonText(t, m, r)).join(' · ')}</div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          )}

          <section className="card">
            <header>
              <h3>{t('overview.traders')}</h3>
              <span className="grow" />
              <span className="mut" style={{ fontSize: 13 }}>
                {t('overview.tradersHint')}
              </span>
            </header>
            <div className="bd">
              <Traders />
            </div>
          </section>

          <section className="card">
            <header>
              <h3>{t('nav.hideout')}</h3>
              <span className="grow" />
              <a className="lnk" href={href('hideout')}>
                {t('overview.open')} <Ico n="right" className="sm" />
              </a>
            </header>
            <div className="bd tight">
              {ready.length === 0 && almost.length === 0 && timers.length === 0 && <p className="mut">{t('overview.nothingToBuild')}</p>}
              <ul className="soon">
                {timers.map((x) => (
                  <li key={x.key}>
                    <span className="chip info">
                      <Ico n="clock" />
                      {t(x.kind === 'build' ? 'timers.chipBuild' : 'timers.chipCraft')}
                    </span>
                    <a className="grow nm lnk" style={{ color: 'var(--tx)' }} href={href('hideout', x.station)}>
                      {m.stationName(x.station)} {x.kind === 'build' ? x.timer.level : x.timer.name && `· ${x.timer.name}`}
                    </a>
                    <span className="mut tleft">
                      <TimerText timer={x.timer} short />
                    </span>
                  </li>
                ))}
                {ready.map((s) => (
                  <li key={s.station.id}>
                    <span className="chip ok">{t('overview.ready')}</span>
                    <a className="grow nm lnk" style={{ color: 'var(--tx)' }} href={href('hideout', s.station.id)}>
                      {s.station.name} {s.next?.level}
                    </a>
                  </li>
                ))}
                {almost.map((s) => (
                  <li key={s.station.id}>
                    <span className="chip warn">{t('overview.itemsLeft', { count: s.missingItems })}</span>
                    <a className="grow nm lnk" style={{ color: 'var(--tx)' }} href={href('hideout', s.station.id)}>
                      {s.station.name} {s.next?.level}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/** Now and then, a reminder to save the progress as a file (the browser can lose it). */
/** The friends who share their progress, and the maps where they have the player's quests too. */
function Friends() {
  const { t } = useTranslation();
  const m = useM();
  const setUI = useUI((s) => s.set);
  const friends = useFriendQuests(m);
  const rows = useMemo(() => sharedByMap(m.maps, friends).slice(0, 4), [m.maps, friends]);
  if (!friends.length) return null;
  return (
    <section className="card">
      <header>
        <h3>{t('overview.friends')}</h3>
        <span className="grow" />
        <button type="button" className="lnk" onClick={() => setUI({ sheet: 'sync' })}>
          {t('overview.friendsManage')}
        </button>
      </header>
      <div className="bd">
        <ul className="frwho">
          {friends.map((f) => (
            <li key={f.id}>
              <span className="fdot" style={{ background: friendColor(f.color) }} aria-hidden="true" />
              <b>{f.name}</b>
              <span className="mut">{t('overview.friendLevel', { level: f.level })}</span>
            </li>
          ))}
        </ul>
        {rows.length ? (
          <>
            <p className="mut small">{t('overview.friendsMaps')}</p>
            <div className="frmaps">
              {rows.map(({ info, count, friends: who }) => (
                <a key={info.map.id} className="frmap" href={href('map', info.map.id)}>
                  <b>{info.map.name}</b>
                  <span className="grow">{t('overview.friendsShared', { count })}</span>
                  <FriendDots friends={who} />
                </a>
              ))}
            </div>
          </>
        ) : (
          <p className="mut small">{t('overview.friendsNone')}</p>
        )}
      </div>
    </section>
  );
}

function BackupNudge() {
  const { t } = useTranslation();
  const [due, setDue] = useState(() => backupDue(savedState()));
  if (!due) return null;
  return (
    <section className="nudge" aria-label={t('backup.nudgeTitle')}>
      <Ico n="download" />
      <div className="grow">
        <b>{t('backup.nudgeTitle')}</b>
        <p>{t('backup.nudgeText', { days: BACKUP_DAYS })}</p>
      </div>
      <div className="btns">
        <button
          type="button"
          className="btn pri sm"
          onClick={() => {
            downloadBackup();
            setDue(false);
          }}
        >
          {t('backup.save')}
        </button>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => {
            snoozeBackup();
            setDue(false);
          }}
        >
          {t('backup.later')}
        </button>
      </div>
    </section>
  );
}

/** What the wiki changed in the quests since the player was last here (scripts/data/compare.ts). */
function ChangesNudge() {
  const { t } = useTranslation();
  const m = useM();
  const [unseen, setUnseen] = useState(() => unseenChanges(m.b.data.meta.changes));
  if (!unseen.length) return null;
  return (
    <section className="nudge newdata" aria-label={t('changes.title')}>
      <Ico n="sparkle" />
      <div className="grow">
        <b>{t('changes.title')}</b>
        <p>{t('changes.nudge')}</p>
        <ChangeList changes={unseen} max={6} />
      </div>
      <div className="btns">
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => {
            markChangesSeen(unseen);
            setUnseen([]);
          }}
        >
          {t('changes.ok')}
        </button>
      </div>
    </section>
  );
}

/** The events and the season that run now, each with how many of its quests are open. */
function Events() {
  const { t } = useTranslation();
  const m = useM();
  const mode = useStore((s) => s.settings.mode);
  const today = localDay();
  if (!m.events.length)
    return (
      <section className="event">
        <Ico n="sparkle" className="lg" />
        <div>
          <b>{t('overview.noEvents')}</b>
          <p className="mut" style={{ fontSize: 14 }}>
            {t('overview.noEventsHint', { mode: t(`modeInText.${mode}`) })}
          </p>
        </div>
      </section>
    );
  return (
    <section className="card">
      <header>
        <h3>{t('overview.events')}</h3>
        <span className="grow" />
        <button
          type="button"
          className="lnk"
          onClick={() => {
            useQuestFilters.getState().set({ event: ALL_EVENTS, show: 'all' });
            go('quests');
          }}
        >
          {t('overview.eventQuests')} <Ico n="right" className="sm" />
        </button>
      </header>
      <div className="bd tight">
        <ul className="soon">
          {m.events.map((e) => {
            const open = e.taskIds.filter((id) => {
              const s = m.states.get(id)?.status;
              return s === 'available' || s === 'maybe';
            }).length;
            const left = e.end ? daysLeft(e.end, today) : undefined;
            return (
              <li key={e.id}>
                <span className={`chip ${e.kind === 'season' ? 'info' : 'warn'}`}>{t(`quests.eventKind.${e.kind}`)}</span>
                <div className="grow">
                  <a className="nm lnk" style={{ color: 'var(--tx)' }} href={e.wiki} target="_blank" rel="noreferrer">
                    {e.name}
                  </a>
                  <div className="why">
                    {t('overview.eventOpen', { count: open, total: e.taskIds.length })}
                    {left !== undefined && ` · ${left <= 0 ? t('quests.endsToday') : t('quests.daysLeft', { count: left })}`}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Hero({ info, best }: { info: MapInfo; best: boolean }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const setUI = useUI((s) => s.set);
  const plan = info.plan;
  const dots = plan
    ? info.quests.flatMap((q) =>
        q.pins
          .filter((pin) => !pinDone(q.task, pin, p.objectives))
          .map((pin, i) => ({ key: `${q.task.id}-${i}`, x: pin.x / plan.width, y: pin.y / plan.height })),
      )
    : [];
  return (
    <section className="card hero">
      <div className="info">
        <span className="kicker lbl">
          <Ico n="raid" className="sm" />
          {best ? t('overview.bestMap') : t('overview.planRaid')}
        </span>
        <h3>{info.map.name}</h3>
        <Why info={info} />
        <div className="facts">
          <div className="fact">
            <b>{info.quests.length}</b>
            <span>{t('overview.factQuests', { count: info.quests.length })}</span>
          </div>
          <div className="fact">
            <b>{info.open}</b>
            <span>{t('overview.factObjectives', { count: info.open })}</span>
          </div>
          <div className="fact">
            <b>{info.bring.length}</b>
            <span>{t('overview.factBring')}</span>
          </div>
        </div>
        <ul className="qmini">
          {info.quests.slice(0, 5).map((q) => (
            <li key={q.task.id}>
              <Av trader={m.trader.get(q.task.traderId)} />
              <a className="nm" href={href('quests', q.task.id)} style={{ color: 'inherit', textDecoration: 'none' }}>
                {q.task.name}
              </a>
              {q.task.kappa && <Ico n="star" className="sm kap" title="Kappa" />}
            </li>
          ))}
          {info.quests.length > 5 && <li className="mut">{t('overview.andMore', { count: info.quests.length - 5 })}</li>}
        </ul>
        <div className="acts">
          <a className="btn pri" href={href('map', info.map.id)}>
            <Ico n="map" />
            {t('overview.openMap')}
          </a>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setUI({ raid: true });
              go('map', info.map.id);
            }}
          >
            <Ico n="raid" />
            {t('overview.raidMode')}
          </button>
        </div>
      </div>
      <div className="mapimg">
        {plan && (
          <div className="mv" style={{ ['--ratio' as string]: plan.width / plan.height }}>
            <img src={wikiThumb(plan.image, 1024)} alt={t('overview.mapAlt', { map: info.map.name })} />
            {dots.map((d) => (
              <i key={d.key} className="dotpin" style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%` }} />
            ))}
          </div>
        )}
        <span className="maptag chip">
          <Ico n="pin" />
          {t('overview.placesMarked', { count: dots.length, n: num(dots.length) })}
        </span>
      </div>
    </section>
  );
}

/** Why a map is worth a raid: what counts for more than one more quest (see domain/plan.ts). */
function Why({ info }: { info: MapInfo }) {
  const { t } = useTranslation();
  const w = info.worth;
  const reasons: { key: string; cls: string; icon: IconName; text: string }[] = [];
  if (w.started) reasons.push({ key: 'started', cls: 'ac', icon: 'play', text: t('overview.whyStarted', { count: w.started }) });
  if (w.kappa) reasons.push({ key: 'kappa', cls: 'warn', icon: 'star', text: t('overview.whyKappa', { count: w.kappa }) });
  if (w.opens) reasons.push({ key: 'opens', cls: 'ok', icon: 'unlock', text: t('overview.whyOpens', { count: w.opens }) });
  if (info.keys) reasons.push({ key: 'keys', cls: 'out', icon: 'key', text: t('overview.whyKeys', { count: info.keys }) });
  if (!reasons.length) return null;
  return (
    <ul className="why" aria-label={t('overview.whyTitle')}>
      {reasons.map((r) => (
        <li key={r.key} className={`chip ${r.cls}`}>
          <Ico n={r.icon} />
          {r.text}
        </li>
      ))}
    </ul>
  );
}

function EmptyHero() {
  const { t } = useTranslation();
  return (
    <section className="card">
      <div className="empty">
        <h3>{t('overview.emptyTitle')}</h3>
        <p>{t('overview.emptyText')}</p>
      </div>
    </section>
  );
}

function Stat({ label, done, total, color, onClick }: { label: string; done: number; total: number; color?: string; onClick: () => void }) {
  const p = total ? done / total : 0;
  return (
    <button type="button" className="stat" onClick={onClick} style={{ border: 0, textAlign: 'left' }}>
      <Ring p={p} color={color}>
        {Math.round(p * 100)}
      </Ring>
      <div>
        <b>
          {done}/{total}
        </b>
        <span>{label}</span>
      </div>
    </button>
  );
}

function Traders() {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const setTraderLevel = useStore((s) => s.setTraderLevel);
  const list = m.b.data.traders.filter((x) => x.levels.length > 1);
  return (
    <div className="trgrid">
      {list.map((x) => {
        const ll = p.traders[x.id] ?? 1;
        return (
          <div className="tr" key={x.id}>
            <Av trader={x} />
            <span className="nm">{x.name}</span>
            <button
              type="button"
              className="ll"
              title={t('overview.llTitle', { trader: x.name, level: ll })}
              aria-label={t('overview.llTitle', { trader: x.name, level: ll })}
              onClick={() => setTraderLevel(x.id, ll >= x.levels.length ? 1 : ll + 1)}
            >
              LL{ll}
            </button>
          </div>
        );
      })}
    </div>
  );
}
