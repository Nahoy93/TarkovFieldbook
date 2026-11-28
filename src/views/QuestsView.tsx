import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Seg, Toggle } from '../components/controls.tsx';
import type { GameData, Task } from '../data/types.ts';
import type { Lookups } from '../data/useGameData.ts';
import {
  computeTaskStates,
  isForFaction,
  kappaProgress,
  marksWithPrerequisites,
  sortTasks,
  tradersWithLevels,
  type TaskState,
  type TaskStatus,
} from '../domain/quests.ts';
import { useFormat } from '../format.ts';
import { useProfile, useStore } from '../state/store.ts';
import { QuestCard } from './QuestCard.tsx';
import { TraderLevels } from './TraderLevels.tsx';

type StatusFilter = TaskStatus | 'all';
const STATUS_FILTERS: StatusFilter[] = ['available', 'maybe', 'locked', 'done', 'failed', 'all'];
const PAGE = 40;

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
  const query = useDeferredValue(search.trim());

  const tasks = useMemo(
    () => sortTasks(data.tasks.filter((task) => isForFaction(task, profile.faction)), data.traders),
    [data.tasks, data.traders, profile.faction],
  );
  const states = useMemo(() => computeTaskStates(tasks, profile), [tasks, profile]);
  const kappa = kappaProgress(tasks, profile);

  // Everything except the status and trader filters.
  const base = tasks.filter(
    (task) =>
      (mapId === 'all' || (mapId === 'none' ? task.mapId === null : task.mapId === mapId)) &&
      (!kappaOnly || task.kappa) &&
      (!lightkeeperOnly || task.lightkeeper) &&
      matchesSearch(task, query),
  );
  const statusOf = (task: Task) => (states.get(task.id) as TaskState).status;
  const statusCount = (filter: StatusFilter) =>
    base.filter((task) => (filter === 'all' || statusOf(task) === filter) && (!traderId || task.traderId === traderId)).length;
  const byStatus = base.filter((task) => status === 'all' || statusOf(task) === status);
  const visible = byStatus.filter((task) => !traderId || task.traderId === traderId);

  const traderCounts = new Map<string, number>();
  for (const task of byStatus) traderCounts.set(task.traderId, (traderCounts.get(task.traderId) ?? 0) + 1);
  const traders = data.traders.filter((tr) => tasks.some((task) => task.traderId === tr.id));
  const levelRows = useMemo(() => tradersWithLevels(data.traders, data.tasks), [data.traders, data.tasks]);
  const maybeCount = status === 'available' ? statusCount('maybe') : 0;
  const mapsWithTasks = data.maps.filter((m) => tasks.some((task) => task.mapId === m.id));

  const resetPaging = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setShown(PAGE);
  };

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

        <div>
          <h4 id="trader-filter">{t('quests.traders')}</h4>
          <div className="fl" role="group" aria-labelledby="trader-filter">
            <button type="button" aria-pressed={traderId === null} onClick={() => resetPaging(setTraderId)(null)}>
              {t('quests.allTraders')}
              <span className="n">{byStatus.length}</span>
            </button>
            {traders.map((tr) => (
              <button key={tr.id} type="button" aria-pressed={traderId === tr.id} onClick={() => resetPaging(setTraderId)(tr.id)}>
                <span className="av" aria-hidden="true">
                  {tr.name.slice(0, 2)}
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
        <p className="cnt-line">{t('quests.showing', { count: visible.length })}</p>
        {profile.faction === null && <p className="hint">{t('quests.chooseFaction')}</p>}
        {status === 'maybe' && <p className="hint">{t('quests.maybeHint')}</p>}
        {visible.length === 0 && <p className="empty">{t('quests.empty')}</p>}
        {visible.slice(0, shown).map((task) => (
          <QuestCard
            key={task.id}
            task={task}
            state={states.get(task.id) as TaskState}
            level={profile.level}
            traderLevels={profile.traders}
            lookups={lookups}
            format={format}
            onMark={(mark) => markTasks({ [task.id]: mark })}
            onMarkChain={() => markTasks(marksWithPrerequisites(task.id, tasks, profile.tasks))}
          />
        ))}
        {visible.length > shown && (
          <button type="button" className="btn more" onClick={() => setShown((n) => n + PAGE)}>
            {t('quests.showMore', { count: Math.min(PAGE, visible.length - shown) })}
          </button>
        )}
        {maybeCount > 0 && visible.length <= shown && (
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
