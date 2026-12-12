/**
 * Quests: a compact list (grouped by trader or by event, filtered by status, trader, map and
 * collections) beside the chosen quest's details. One click marks a quest done; an undo toast says
 * what opened.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { useM } from '../App.tsx';
import { setTaskMark } from '../app/actions.ts';
import { Ico } from '../app/icons.tsx';
import { fold, isActive } from '../app/model.ts';
import { go } from '../app/route.ts';
import { reasonText } from '../app/text.ts';
import { Av, Chk, Status, Step, typing, useMedia, useUI, WIDE } from '../app/ui.tsx';
import type { GameData, GameEvent, Task } from '../data/types.ts';
import { daysLeft, localDay } from '../domain/events.ts';
import { isChosenAway, isQuestSort, QUEST_SORTS, sortQuests, type QuestSort } from '../domain/quests.ts';
import { num, useFormat } from '../format.ts';
import { useStore } from '../state/store.ts';
import QuestDetail from './QuestDetail.tsx';

type Show = 'todo' | 'locked' | 'done' | 'all';
/** Every quest (null), the quests of all running events ('*'), or one event's id. */
type EventFilter = string | null;
export const ALL_EVENTS = '*';

/** The chosen order is remembered in this browser only; it is not part of the saved progress. */
const SORT_KEY = 'tarkovfieldbook.questSort';
function savedSort(): QuestSort {
  try {
    const value = localStorage.getItem(SORT_KEY);
    return isQuestSort(value) ? value : 'trader';
  } catch {
    return 'trader';
  }
}

interface Filters {
  q: string;
  show: Show;
  trader: string | null;
  /** A map id, '' for every map, or 'none' for quests on any map. */
  mapId: string;
  kappa: boolean;
  lk: boolean;
  sort: QuestSort;
  event: EventFilter;
  set: (patch: Partial<Omit<Filters, 'set' | 'clear'>>) => void;
  clear: () => void;
}

/** The filters stay as they are while the player looks at other pages. */
export const useQuestFilters = create<Filters>((set) => ({
  q: '',
  show: 'todo',
  trader: null,
  mapId: '',
  kappa: false,
  lk: false,
  sort: savedSort(),
  event: null,
  set: (patch) => set(patch),
  clear: () => set({ q: '', trader: null, mapId: '', kappa: false, lk: false, event: null }),
}));

const searchCache = new WeakMap<GameData, Map<string, string>>();
function searchIndex(data: GameData) {
  let index = searchCache.get(data);
  if (!index) {
    const trader = new Map(data.traders.map((t) => [t.id, t.name]));
    const map = new Map(data.maps.map((m) => [m.id, m.name]));
    index = new Map(
      data.tasks.map((t) => [
        t.id,
        fold(
          [
            t.name,
            trader.get(t.traderId),
            t.mapId && map.get(t.mapId),
            ...t.objectives.map((o) => `${o.description} ${(o.items ?? []).map((i) => i.name).join(' ')} ${o.questItem?.name ?? ''}`),
            ...t.keys.flatMap((k) => k.keys.map((i) => i.name)),
          ].join(' '),
        ),
      ]),
    );
    searchCache.set(data, index);
  }
  return index;
}

export default function Quests({ id }: { id?: string }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const setTraderLevel = useStore((s) => s.setTraderLevel);
  const f = useQuestFilters();
  const wide = useMedia(WIDE);
  const index = searchIndex(m.b.data);
  const search = useRef<HTMLInputElement>(null);
  const rows = useRef(new Map<string, HTMLDivElement>());

  // A chosen event can be gone after a switch of game mode.
  let event: EventFilter = null;
  if (f.event === ALL_EVENTS && m.events.length) event = ALL_EVENTS;
  else if (m.events.some((e) => e.id === f.event)) event = f.event;

  const list = useMemo(() => {
    const words = fold(f.q).split(' ').filter(Boolean);
    const inEvent = (task: Task) =>
      event === null || (event === ALL_EVENTS ? m.taskEvents.has(task.id) : (m.taskEvents.get(task.id) ?? []).some((e) => e.id === event));
    const out = m.tasks.filter((task) => {
      const s = m.states.get(task.id)!;
      if (f.show === 'todo' && !isActive(s)) return false;
      if (f.show === 'locked' && s.status !== 'locked') return false;
      if (f.show === 'done' && s.status !== 'done' && s.status !== 'failed') return false;
      if (f.trader && task.traderId !== f.trader) return false;
      if (f.mapId === 'none' && task.mapId !== null) return false;
      if (f.mapId && f.mapId !== 'none' && task.mapId !== f.mapId && !task.objectives.some((o) => o.mapIds.includes(f.mapId))) return false;
      if (f.kappa && !task.kappa) return false;
      if (f.lk && !task.lightkeeper) return false;
      if (!inEvent(task)) return false;
      if (words.length) {
        const text = index.get(task.id) ?? '';
        if (!words.every((w) => text.includes(w))) return false;
      }
      return true;
    });
    return sortQuests(out, f.sort, (mid) => m.mapName(mid));
  }, [m, f.show, f.trader, f.mapId, f.kappa, f.lk, f.q, f.sort, event, index]);

  const selected = id ? m.task.get(id) : undefined;

  // Keyboard: J/K (or arrows) move, X marks done, Esc closes, F searches.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      if (ui.palette || ui.sheet || ui.lightbox || ui.keys) return;
      if (e.key === 'Escape' && id) {
        go('quests');
        return;
      }
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const at = list.findIndex((task) => task.id === id);
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        const next = list[Math.min(list.length - 1, at + 1)];
        if (next) go('quests', next.id);
      } else if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = list[Math.max(0, at - 1)];
        if (prev) go('quests', prev.id);
      } else if (e.key === 'x' && id) {
        setTaskMark(m, id, m.profile.tasks[id] === 'done' ? null : 'done');
      } else if (e.key === 'f' && !e.shiftKey) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [list, id, m]);

  useEffect(() => {
    if (id) rows.current.get(id)?.scrollIntoView?.({ block: 'nearest' });
  }, [id]);

  const traders = m.b.data.traders.filter((x) => m.tasks.some((task) => task.traderId === x.id));
  const maps = m.b.data.maps.filter((x) => m.tasks.some((task) => task.mapId === x.id));

  // With an event chosen the list is grouped by event, each with all its quests (events have few).
  type Group = { key: string; traderId?: string; event?: GameEvent; total?: number; tasks: Task[] };
  const groups: Group[] = [];
  if (event !== null) {
    for (const e of event === ALL_EVENTS ? m.events : m.events.filter((x) => x.id === event)) {
      const ids = new Set(e.taskIds);
      groups.push({ key: e.id, event: e, total: m.tasks.filter((task) => ids.has(task.id)).length, tasks: list.filter((task) => ids.has(task.id)) });
    }
  } else if (f.sort === 'trader') {
    for (const task of list) {
      const last = groups[groups.length - 1];
      if (last?.traderId === task.traderId) last.tasks.push(task);
      else groups.push({ key: task.traderId, traderId: task.traderId, tasks: [task] });
    }
  } else groups.push({ key: 'all', tasks: list });

  const filtered = !!(f.q || f.trader || f.mapId || f.kappa || f.lk || event);
  const shows: [Show, number][] = [
    ['todo', m.counts.todo],
    ['locked', m.counts.locked],
    ['done', m.counts.done + m.counts.failed],
    ['all', m.tasks.length],
  ];

  return (
    <div className="qpage">
      <div className="listcol">
        <div className="qtools">
          <div className="r">
            <label className="fld">
              <Ico n="search" />
              <input ref={search} value={f.q} onChange={(e) => f.set({ q: e.target.value })} placeholder={t('quests.search')} aria-label={t('quests.searchLabel')} />
              {f.q && (
                <button type="button" className="btn ghost ic sm" onClick={() => f.set({ q: '' })} aria-label={t('quests.clearSearch')}>
                  <Ico n="close" className="sm" />
                </button>
              )}
            </label>
            <select
              className="sel"
              value={f.sort}
              onChange={(e) => {
                const sort = e.target.value;
                if (!isQuestSort(sort)) return;
                f.set({ sort });
                try {
                  localStorage.setItem(SORT_KEY, sort);
                } catch {
                  // Private windows can refuse storage; the order then lasts until the page is reloaded.
                }
              }}
              aria-label={t('quests.sort')}
            >
              {QUEST_SORTS.map((s) => (
                <option key={s} value={s}>
                  {t('quests.sortOption', { sort: t(`quests.sortBy.${s}`) })}
                </option>
              ))}
            </select>
          </div>
          <div className="r">
            <div className="seg" role="group" aria-label={t('quests.statusFilter')}>
              {shows.map(([v, n]) => (
                <button type="button" key={v} aria-pressed={f.show === v} onClick={() => f.set({ show: v })}>
                  {t(`quests.show.${v}`)}
                  <span className="n">{n}</span>
                </button>
              ))}
            </div>
            <select className="sel" value={f.mapId} onChange={(e) => f.set({ mapId: e.target.value })} aria-label={t('quests.map')}>
              <option value="">{t('quests.allMaps')}</option>
              {maps.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
              <option value="none">{t('quests.anyMap')}</option>
            </select>
            <button type="button" className="fchip" aria-pressed={f.kappa} onClick={() => f.set({ kappa: !f.kappa })} title={t('quests.kappaOnly')}>
              <Ico n="star" className="sm" /> Kappa
            </button>
            <button type="button" className="fchip" aria-pressed={f.lk} onClick={() => f.set({ lk: !f.lk })} title={t('quests.lightkeeperOnly')}>
              <Ico n="beacon" className="sm" /> Lightkeeper
            </button>
          </div>
          {m.events.length > 0 && (
            <div className="fchips" role="group" aria-label={t('quests.events')}>
              <button type="button" className="fchip" aria-pressed={event === null} onClick={() => f.set({ event: null })}>
                {t('quests.allQuests')}
              </button>
              {m.events.length > 1 && (
                <button type="button" className="fchip" aria-pressed={event === ALL_EVENTS} onClick={() => f.set({ event: ALL_EVENTS })}>
                  {t('quests.allEvents')}
                </button>
              )}
              {m.events.map((e) => (
                <button type="button" key={e.id} className="fchip ev" aria-pressed={event === e.id} onClick={() => f.set({ event: event === e.id ? null : e.id })}>
                  <Ico n="sparkle" className="sm" />
                  {e.name}
                </button>
              ))}
            </div>
          )}
          <div className="fchips" role="group" aria-label={t('quests.traders')}>
            {traders.map((x) => (
              <button type="button" key={x.id} className="fchip" aria-pressed={f.trader === x.id} onClick={() => f.set({ trader: f.trader === x.id ? null : x.id })}>
                <Av trader={x} />
                {x.name}
              </button>
            ))}
          </div>
        </div>

        <p className="qcount">
          {t('quests.showing', { count: list.length, n: num(list.length) })}
          {filtered && (
            <>
              {' · '}
              <button type="button" className="lnk" onClick={f.clear}>
                {t('quests.clearFilters')}
              </button>
            </>
          )}
        </p>
        {p.faction === null && <p className="hint">{t('quests.chooseFaction')}</p>}

        {groups.map((g) => {
          const trader = g.traderId ? m.trader.get(g.traderId) : undefined;
          const ll = g.traderId ? (p.traders[g.traderId] ?? 1) : 1;
          return (
            <section key={g.key} aria-label={g.event?.name}>
              {g.event && <EventHeader event={g.event} shown={g.tasks.length} total={g.total ?? 0} />}
              {trader && (
                <div className="ghead">
                  <Av trader={trader} />
                  <h3>{trader.name}</h3>
                  <span className="cnt">{g.tasks.length}</span>
                  <span className="grow" />
                  {trader.levels.length > 1 && (
                    <span className="trll">
                      LL
                      <Step
                        sm
                        value={ll}
                        min={1}
                        max={trader.levels.length}
                        onChange={(n) => setTraderLevel(trader.id, n)}
                        label={t('quests.traderLevel', { trader: trader.name })}
                      />
                    </span>
                  )}
                </div>
              )}
              <div role="listbox" aria-label={trader ? t('quests.fromTrader', { trader: trader.name }) : t('nav.quests')}>
                {g.tasks.map((task) => (
                  <Row key={task.id} task={task} selected={task.id === id} refCb={(el) => (el ? rows.current.set(task.id, el) : rows.current.delete(task.id))} />
                ))}
              </div>
            </section>
          );
        })}

        {!list.length && event === null && (
          <div className="empty">
            <h3>{f.show === 'todo' && !filtered ? t('quests.nothingToDo') : t('quests.noneHere')}</h3>
            <p>{filtered ? t('quests.tryFilter') : t('quests.tryTab')}</p>
          </div>
        )}

        {wide && (
          <div className="keys-hint">
            <span>
              <kbd>J</kbd>
              <kbd>K</kbd> {t('quests.keyBrowse')}
            </span>
            <span>
              <kbd>X</kbd> {t('quests.keyDone')}
            </span>
            <span>
              <kbd>F</kbd> {t('quests.keySearch')}
            </span>
            <span>
              <kbd>Ctrl</kbd>
              <kbd>K</kbd> {t('quests.keyEverywhere')}
            </span>
          </div>
        )}
      </div>

      {selected ? (
        <QuestDetail task={selected} key={selected.id} />
      ) : (
        wide && (
          <aside className="detail">
            <div className="dempty">
              <Ico n="quests" />
              <h3 style={{ color: 'var(--tx)' }}>{t('quests.pick')}</h3>
              <p>{t('quests.pickHint')}</p>
            </div>
          </aside>
        )
      )}
    </div>
  );
}

/** An event above its quests: when it runs, what it changes and how many of its quests the filters show. */
function EventHeader({ event, shown, total }: { event: GameEvent; shown: number; total: number }) {
  const { t } = useTranslation();
  const format = useFormat();
  const today = localDay();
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
    <header className={`evh${event.kind === 'season' ? ' season' : ''}`}>
      <div className="evt">
        <h3>{event.name}</h3>
        <span className={`chip ${event.kind === 'season' ? 'info' : 'warn'}`}>{t(`quests.eventKind.${event.kind}`)}</span>
        {dates && <span className="mut">{dates}</span>}
        {left !== undefined && left >= 0 && <span className="chip bad">{left === 0 ? t('quests.endsToday') : t('quests.daysLeft', { count: left })}</span>}
        <a className="lnk" href={event.wiki} target="_blank" rel="noreferrer">
          {t('common.wiki')} <Ico n="external" className="sm" />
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
      <p className="mut">
        {total === 0 ? t('quests.eventNoQuests') : t('quests.eventQuests', { count: total })}
        {total > shown && ` · ${t('quests.eventHidden', { count: total - shown })}`}
      </p>
    </header>
  );
}

function Row({ task, selected, refCb }: { task: Task; selected: boolean; refCb: (el: HTMLDivElement | null) => void }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const s = m.states.get(task.id)!;
  const done = s.status === 'done';
  const objectives = task.objectives.filter((o) => !o.optional);
  const ticked = objectives.filter((o) => p.objectives[o.id]).length;
  const why = s.status === 'locked' ? s.reasons[0] : undefined;
  const events = m.taskEvents.get(task.id) ?? [];
  return (
    <div
      ref={refCb}
      className={`qrow is-${s.status}`}
      role="option"
      aria-selected={selected}
      aria-label={task.name}
      tabIndex={0}
      onClick={() => go('quests', task.id)}
      onKeyDown={(e) => e.key === 'Enter' && go('quests', task.id)}
    >
      <Chk
        on={done}
        label={done ? t('quests.isDone', { quest: task.name }) : t('quests.markDoneOf', { quest: task.name })}
        onChange={() => setTaskMark(m, task.id, done ? null : 'done')}
      />
      <div className="nm-wrap">
        <div className="t">
          <b>{task.name}</b>
          {task.kappa && (
            <span className="kap" title={t('quests.forKappa')}>
              <Ico n="star" className="sm" />
            </span>
          )}
          {task.lightkeeper && (
            <span className="lk" title={t('quests.forLightkeeper')}>
              <Ico n="beacon" className="sm" />
            </span>
          )}
        </div>
        <div className="sub">
          {s.status !== 'available' && s.status !== 'locked' && <Status s={s.status} />}
          {isChosenAway(s) && <span className="chip bad">{t('quests.chosenAway')}</span>}
          {events.map((e) => (
            <span key={e.id} className="chip ev">
              {e.name}
            </span>
          ))}
          <span>
            <Ico n="pin" />
            {m.mapName(task.mapId) ?? t('quests.anyMap')}
          </span>
          {why ? (
            <span className="lockwhy">
              <Ico n="lock" />
              {reasonText(t, m, why)}
              {s.reasons.length > 1 && ` +${s.reasons.length - 1}`}
            </span>
          ) : (
            objectives.length > 0 &&
            s.status !== 'done' && (
              <span>
                <Ico n="check" />
                {t('quests.objectivesTicked', { ticked, total: objectives.length })}
              </span>
            )
          )}
        </div>
      </div>
      <div className="meta">
        {task.minLevel > 1 && <span className={`lv${task.minLevel > p.level ? ' hot' : ''}`}>{t('quests.levelShort', { level: task.minLevel })}</span>}
        {task.rewards.xp > 0 && <span className="xp hidem">{num(task.rewards.xp)} XP</span>}
        <Ico n="right" className="sm chev" />
      </div>
    </div>
  );
}
