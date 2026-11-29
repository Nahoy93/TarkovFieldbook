import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Seg, Toggle } from '../components/controls.tsx';
import type { GameData, GameEvent, Task } from '../data/types.ts';
import type { Lookups } from '../data/useGameData.ts';
import { daysLeft, eventsByTask, localDay, runningEvents } from '../domain/events.ts';
import {
  completedByTier,
  computeTaskStates,
  isForFaction,
  kappaProgress,
  marksWithPrerequisites,
  isQuestSort,
  QUEST_SORTS,
  sortQuests,
  sortTasks,
  tierKey,
  tradersWithLevels,
  type QuestSort,
  type TaskState,
  type TaskStatus,
} from '../domain/quests.ts';
import { useFormat, type Format } from '../format.ts';
import { useProfile, useStore } from '../state/store.ts';
import { QuestCard } from './QuestCard.tsx';
import { TraderLevels } from './TraderLevels.tsx';

type StatusFilter = TaskStatus | 'all';
const STATUS_FILTERS: StatusFilter[] = ['available', 'maybe', 'locked', 'done', 'failed', 'all'];
const PAGE = 40;
/** The event filter: every quest (null), the quests of all running events, or one event's id. */
type EventFilter = string | null;
const ALL_EVENTS = '*';
/** The chosen sort order is remembered in this browser only; it is not part of the saved progress. */
const SORT_KEY = 'tarkovfieldbook.questSort';

function savedSort(): QuestSort {
  try {
    const value = localStorage.getItem(SORT_KEY);
    return isQuestSort(value) ? value : 'trader';
  } catch {
    return 'trader';
  }
}

/** An event above its quests: when it runs, what it changes and how many of its quests the filters show. */
function EventHeader({ event, today, shown, total, format }: { event: GameEvent; today: string; shown: number; total: number; format: Format }) {
  const { t } = useTranslation();
  const left = event.end ? daysLeft(event.end, today) : undefined;
  let dates: string | undefined;
  if (event.start && event.end) dates = format.dayRange(event.start, event.end);
  else if (event.start) dates = t('quests.eventSince', { date: format.day(event.start) });
  // Season rules read "Name: effect".
  const change = (text: string) => {
    const at = event.kind === 'season' ? text.indexOf(': ') : -1;
    return at > 0 ? (
      <>
        <b>{text.slice(0, at)}</b>
        {text.slice(at)}
      </>
    ) : (
      text
    );
  };
  return (
    <header className={event.kind === 'season' ? 'evh season' : 'evh'}>
      <div className="evt">
        <h3 id={`ev-${event.id}`}>{event.name}</h3>
        <span className="tg">{t(`quests.eventKind.${event.kind}`)}</span>
        {dates && <span className="mute">{dates}</span>}
        {left !== undefined && left >= 0 && (
          <span className="tg hot">{left === 0 ? t('quests.endsToday') : t('quests.daysLeft', { count: left })}</span>
        )}
        <a className="lnk" href={event.wiki} target="_blank" rel="noreferrer">
          {t('quests.wiki')}
        </a>
      </div>
      {event.changes?.length ? (
        <div className="evc">
          <h4>{t(`quests.eventChanges.${event.kind}`)}</h4>
          <ul lang="en">
            {event.changes.map((text) => (
              <li key={text}>{change(text)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mute">
        {total === 0 ? t('quests.eventNoQuests') : t('quests.eventQuests', { count: total })}
        {total > shown && ` · ${t('quests.eventHidden', { count: total - shown })}`}
      </p>
    </header>
  );
}

function matchesSearch(task: Task, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (task.name.toLowerCase().includes(q)) return true;
  if (task.keys.some((g) => g.keys.some((k) => k.name.toLowerCase().includes(q)))) return true;
  return task.objectives.some(
    (o) =>
      o.description.toLowerCase().includes(q) ||
      o.items?.some((i) => i.name.toLowerCase().includes(q)) ||
      o.questItem?.name.toLowerCase().includes(q),
  );
}

export function QuestsView({ data, lookups }: { data: GameData; lookups: Lookups }) {
  const { t } = useTranslation();
  const format = useFormat();
  const profile = useProfile();
  const markTasks = useStore((s) => s.markTasks);
  const setTraderLevel = useStore((s) => s.setTraderLevel);

  const [status, setStatus] = useState<StatusFilter>('available');
  const [traderId, setTraderId] = useState<string | null>(null);
  const [mapId, setMapId] = useState<string>('all');
  const [kappaOnly, setKappaOnly] = useState(false);
  const [lightkeeperOnly, setLightkeeperOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [moreFilters, setMoreFilters] = useState(false);
  const [eventFilter, setEventFilter] = useState<EventFilter>(null);
  const [sort, setSort] = useState<QuestSort>(savedSort);
  const query = useDeferredValue(search.trim());

  const tasks = useMemo(
    () =>
      sortQuests(
        sortTasks(
          data.tasks.filter((task) => isForFaction(task, profile.faction)),
          data.traders,
        ),
        sort,
        lookups.mapName,
      ),
    [data.tasks, data.traders, profile.faction, sort, lookups],
  );
  const states = useMemo(() => computeTaskStates(tasks, profile), [tasks, profile]);
  const tiers = useMemo(() => completedByTier(tasks, profile.tasks), [tasks, profile.tasks]);
  const tierDone = (traderId: string, level: number) => tiers.get(tierKey(traderId, level)) ?? 0;
  const kappa = kappaProgress(tasks, profile);

  const today = localDay();
  const events = useMemo(() => runningEvents(data.events ?? [], today), [data.events, today]);
  const taskEvents = useMemo(() => eventsByTask(events), [events]);
  // A chosen event can be gone after a switch of game mode.
  let activeEvent: EventFilter = null;
  if (eventFilter === ALL_EVENTS && events.length) activeEvent = ALL_EVENTS;
  else if (events.some((e) => e.id === eventFilter)) activeEvent = eventFilter;
  const inEvent = (task: Task, filter: EventFilter = activeEvent) =>
    filter === null || (filter === ALL_EVENTS ? taskEvents.has(task.id) : (taskEvents.get(task.id) ?? []).some((e) => e.id === filter));
  const ofTrader = (task: Task) => !traderId || task.traderId === traderId;

  // Everything except the status and trader filters.
  const base = tasks.filter(
    (task) =>
      (mapId === 'all' || (mapId === 'none' ? task.mapId === null : task.mapId === mapId)) &&
      (!kappaOnly || task.kappa) &&
      (!lightkeeperOnly || task.lightkeeper) &&
      matchesSearch(task, query),
  );
  const statusOf = (task: Task) => (states.get(task.id) as TaskState).status;
  // Each filter counts what the other filters leave.
  const statusCount = (filter: StatusFilter) =>
    base.filter((task) => (filter === 'all' || statusOf(task) === filter) && ofTrader(task) && inEvent(task)).length;
  const byStatus = base.filter((task) => status === 'all' || statusOf(task) === status);
  const eventCount = (filter: EventFilter) => byStatus.filter((task) => ofTrader(task) && inEvent(task, filter)).length;
  const inEvents = byStatus.filter((task) => inEvent(task));
  const visible = inEvents.filter(ofTrader);

  const traderCounts = new Map<string, number>();
  for (const task of inEvents) traderCounts.set(task.traderId, (traderCounts.get(task.traderId) ?? 0) + 1);
  const traders = data.traders.filter((tr) => tasks.some((task) => task.traderId === tr.id));
  const levelRows = useMemo(() => tradersWithLevels(data.traders, data.tasks), [data.traders, data.tasks]);
  const maybeCount = status === 'available' ? statusCount('maybe') : 0;
  const mapsWithTasks = data.maps.filter((m) => tasks.some((task) => task.mapId === m.id));

  const resetPaging = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setShown(PAGE);
  };
  const changeSort = (value: string) => {
    if (!isQuestSort(value)) return;
    resetPaging(setSort)(value);
    try {
      localStorage.setItem(SORT_KEY, value);
    } catch {
      // Private windows can refuse storage; the order then lasts until the page is reloaded.
    }
  };

  // With an event chosen the list is grouped by event, each with all of its quests (events have few).
  const groups =
    activeEvent === null
      ? []
      : (activeEvent === ALL_EVENTS ? events : events.filter((e) => e.id === activeEvent)).map((event) => {
          const ids = new Set(event.taskIds);
          return { event, shown: visible.filter((task) => ids.has(task.id)), total: tasks.filter((task) => ids.has(task.id)).length };
        });

  const card = (task: Task) => (
    <QuestCard
      key={task.id}
      task={task}
      state={states.get(task.id) as TaskState}
      level={profile.level}
      traderLevels={profile.traders}
      marks={profile.tasks}
      events={taskEvents.get(task.id) ?? []}
      tierDone={tierDone}
      lookups={lookups}
      format={format}
      onMark={(mark) => markTasks({ [task.id]: mark })}
      onMarkChain={() => markTasks(marksWithPrerequisites(task.id, tasks, profile.tasks))}
    />
  );

  return (
    <div className="qv">
      <aside className="qf">
        <input
          type="search"
          value={search}
          placeholder={t('quests.search')}
          aria-label={t('quests.search')}
          onChange={(e) => resetPaging(setSearch)(e.target.value)}
        />

        <div>
          <h4>{t('quests.statusFilter')}</h4>
          <Seg
            small
            label={t('quests.statusFilter')}
            value={status}
            onChange={resetPaging(setStatus)}
            options={STATUS_FILTERS.map((s) => ({
              value: s,
              label: (
                <>
                  {t(`quests.status.${s}`)} <span className="n">{statusCount(s)}</span>
                </>
              ),
            }))}
          />
        </div>

        {data.events && (
          <div>
            <h4 id="event-filter">{t('quests.events')}</h4>
            {events.length ? (
              <div className="fl" role="group" aria-labelledby="event-filter">
                <button type="button" aria-pressed={activeEvent === null} onClick={() => resetPaging(setEventFilter)(null)}>
                  {t('quests.allQuests')}
                  <span className="n">{eventCount(null)}</span>
                </button>
                {events.length > 1 && (
                  <button type="button" aria-pressed={activeEvent === ALL_EVENTS} onClick={() => resetPaging(setEventFilter)(ALL_EVENTS)}>
                    {t('quests.allEvents')}
                    <span className="n">{eventCount(ALL_EVENTS)}</span>
                  </button>
                )}
                {events.map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    aria-pressed={activeEvent === event.id}
                    onClick={() => resetPaging(setEventFilter)(event.id)}
                  >
                    <span className={event.kind === 'season' ? 'av ev season' : 'av ev'} aria-hidden="true">
                      {event.kind === 'season' ? 'S' : 'E'}
                    </span>
                    {event.name}
                    <span className="n">{eventCount(event.id)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mute none">{t('quests.noEvents', { mode: t(`modeInText.${data.meta.mode}`) })}</p>
            )}
          </div>
        )}

        <div>
          <h4 id="trader-filter">{t('quests.traders')}</h4>
          <div className="fl" role="group" aria-labelledby="trader-filter">
            <button type="button" aria-pressed={traderId === null} onClick={() => resetPaging(setTraderId)(null)}>
              {t('quests.allTraders')}
              <span className="n">{inEvents.length}</span>
            </button>
            {traders.map((tr) => (
              <button key={tr.id} type="button" aria-pressed={traderId === tr.id} onClick={() => resetPaging(setTraderId)(tr.id)}>
                <span className="av" aria-hidden="true">
                  {tr.image ? <img src={tr.image} alt="" loading="lazy" /> : tr.name.slice(0, 2)}
                </span>
                {tr.name}
                <span className="n">{traderCounts.get(tr.id) ?? 0}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="btn sm more-filters"
          aria-expanded={moreFilters}
          aria-controls="quest-more-filters"
          onClick={() => setMoreFilters((v) => !v)}
        >
          {t('quests.moreFilters')}
        </button>
        <div id="quest-more-filters" className={moreFilters ? 'xf open' : 'xf'}>
          <TraderLevels rows={levelRows} levels={profile.traders} onChange={setTraderLevel} />

          <label className="fld col">
            <span>{t('quests.map')}</span>
            <select value={mapId} onChange={(e) => resetPaging(setMapId)(e.target.value)}>
              <option value="all">{t('quests.allMaps')}</option>
              {mapsWithTasks.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              <option value="none">{t('quests.anyMap')}</option>
            </select>
          </label>

          <div>
            <Toggle checked={kappaOnly} label={t('quests.kappaOnly')} onChange={resetPaging(setKappaOnly)} />
            <Toggle checked={lightkeeperOnly} label={t('quests.lightkeeperOnly')} onChange={resetPaging(setLightkeeperOnly)} />
          </div>

          <div className="kap">
            <h4>{t('quests.kappaProgress')}</h4>
            <p>{t('quests.kappaCount', { done: kappa.done, total: kappa.total })}</p>
            <div className="bar" aria-hidden="true">
              <i style={{ width: `${kappa.total ? (kappa.done / kappa.total) * 100 : 0}%` }} />
            </div>
          </div>
        </div>
      </aside>

      <section className="ql" aria-live="polite">
        <div className="qlh">
          <p className="cnt-line">{t('quests.showing', { count: visible.length })}</p>
          <label className="fld srt">
            <span>{t('quests.sort')}</span>
            <select value={sort} onChange={(e) => changeSort(e.target.value)}>
              {QUEST_SORTS.map((value) => (
                <option key={value} value={value}>
                  {t(`quests.sortBy.${value}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {profile.faction === null && <p className="hint">{t('quests.chooseFaction')}</p>}
        {status === 'maybe' && <p className="hint">{t('quests.maybeHint')}</p>}
        {visible.length === 0 && groups.length === 0 && <p className="empty">{t('quests.empty')}</p>}
        {activeEvent === null && visible.slice(0, shown).map(card)}
        {groups.map((group) => (
          <section key={group.event.id} className="evg" aria-labelledby={`ev-${group.event.id}`}>
            <EventHeader event={group.event} today={today} shown={group.shown.length} total={group.total} format={format} />
            {group.shown.map(card)}
          </section>
        ))}
        {activeEvent === null && visible.length > shown && (
          <button type="button" className="btn more" onClick={() => setShown((n) => n + PAGE)}>
            {t('quests.showMore', { count: Math.min(PAGE, visible.length - shown) })}
          </button>
        )}
        {maybeCount > 0 && (activeEvent !== null || visible.length <= shown) && (
          <p className="hint">
            {t('quests.maybeNote', { count: maybeCount })}{' '}
            <button type="button" className="lnk" onClick={() => resetPaging(setStatus)('maybe')}>
              {t('quests.showMaybe')}
            </button>
          </p>
        )}
      </section>
    </div>
  );
}
