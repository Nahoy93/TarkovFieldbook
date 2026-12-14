/**
 * Hideout: every station as a tile that says at a glance what it waits for (ready, items left,
 * locked, max), filtered by those states; a station's panel counts the next level's items and
 * builds it in one click (the items are used up), with every later level below.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { buildLevel } from '../app/actions.ts';
import { useHideoutFilter } from '../app/filters.ts';
import { Ico, type IconName } from '../app/icons.tsx';
import { needKey, type Blocker, type Model, type StationInfo, type StationStatus } from '../app/model.ts';
import { go, href } from '../app/route.ts';
import { Bar, Fir, ItemIcon, Sheet, StationPic, Step, useUI } from '../app/ui.tsx';
import type { HideoutLevel } from '../data/types.ts';
import { builtLevel } from '../domain/hideout.ts';
import { isCurrency } from '../domain/items.ts';
import { num, shortDuration } from '../format.ts';
import { MAX_SKILL_LEVEL } from '../state/profile.ts';
import { useStore } from '../state/store.ts';

const ORDER: StationStatus[] = ['ready', 'items', 'locked', 'max'];
const LOOK: Record<StationStatus, { cls: string; icon: IconName }> = {
  ready: { cls: 'ok', icon: 'check' },
  items: { cls: 'warn', icon: 'items' },
  locked: { cls: 'lock', icon: 'lock' },
  max: { cls: 'max', icon: 'star' },
};

/** The seasonal snapshot drops found-in-raid from the hideout when the wiki says so. */
const seasonNoFir = (m: Model) =>
  m.b.data.meta.mode === 'seasonal' && !m.b.data.hideout.some((s) => s.levels.some((l) => l.items.some((i) => i.foundInRaid)));

export default function Hideout({ id }: { id?: string }) {
  const { t } = useTranslation();
  const m = useM();
  const { status: filter, set: setFilter } = useHideoutFilter();
  const counts: Record<StationStatus, number> = { ready: 0, items: 0, locked: 0, max: 0 };
  for (const s of m.stations) counts[s.status] += 1;
  const list = m.stations
    .filter((s) => !filter || s.status === filter)
    .sort(
      (a, b) =>
        ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.missingItems - b.missingItems || a.station.name.localeCompare(b.station.name),
    );
  const open = id ? m.stations.find((s) => s.station.id === id) : undefined;

  return (
    <div className="page">
      {seasonNoFir(m) && (
        <p className="note">
          <Ico n="info" className="sm" />
          {t('hideout.seasonalNoFir')}
        </p>
      )}
      <div className="hsum" role="group" aria-label={t('hideout.filter')}>
        {ORDER.map((st) => (
          <button
            key={st}
            type="button"
            className={`kpi ${st === 'ready' ? 'ok' : st === 'items' ? 'warn' : ''}`}
            aria-pressed={filter === st}
            onClick={() => setFilter(filter === st ? null : st)}
          >
            <b>{counts[st]}</b>
            <span>{t(`hideout.status.${st}`)}</span>
          </button>
        ))}
      </div>
      <Skills />
      <div className="hgrid">
        {list.map((s) => (
          <Tile key={s.station.id} s={s} />
        ))}
      </div>
      {open && <StationSheet s={open} />}
    </div>
  );
}

/** What a blocker asks for, in a few words: "Generator 2", "Jaeger LL2". */
function useBlockerText() {
  const { t } = useTranslation();
  const m = useM();
  return (b: Blocker) =>
    b.kind === 'station'
      ? t('hideout.stationReq', { station: m.stationName(b.stationId), level: b.level })
      : b.kind === 'trader'
        ? t('hideout.traderReq', { trader: m.traderName(b.traderId), level: b.level })
        : t('hideout.skillReq', { skill: b.name, level: b.level });
}

/**
 * The skills the hideout needs, with the player's level of each. The game's log has no skills, so
 * they are entered by hand; once one is entered, every skill requirement counts.
 */
function Skills() {
  const { t } = useTranslation();
  const m = useM();
  const skills = m.profile.skills;
  const setSkill = useStore((x) => x.setSkill);
  const { skills: open, setSkills: setOpen } = useHideoutFilter();
  const ref = useRef<HTMLDetailsElement>(null);
  // Each skill once, with the highest level a station still to build needs, and where.
  const needs = new Map<string, { level: number; where: string[] }>();
  for (const s of m.b.data.hideout) {
    const built = builtLevel(s, m.profile.hideout);
    for (const l of s.levels) {
      if (l.level <= built) continue;
      for (const r of l.skills) {
        const n = needs.get(r.name) ?? { level: 0, where: [] };
        n.level = Math.max(n.level, r.level);
        n.where.push(`${s.name} ${l.level}`);
        needs.set(r.name, n);
      }
    }
  }
  useEffect(() => {
    if (open) ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  if (!needs.size) return null;
  const counted = Object.keys(skills).length > 0;
  const enough = [...needs].filter(([name, n]) => (skills[name] ?? 0) >= n.level).length;
  return (
    <details className="card hskills" ref={ref} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <Ico n="star" />
        <b>{t('hideout.skillsTitle')}</b>
        <span className={`chip ${counted ? (enough === needs.size ? 'ok' : 'warn') : 'info'}`}>
          {counted ? t('hideout.skillsEnough', { count: enough, total: needs.size }) : t('hideout.skillsOff')}
        </span>
        <Ico n="down" className="sm caret" />
      </summary>
      <p className="mut">{t('hideout.skillsHint')}</p>
      <ul>
        {[...needs].map(([name, n]) => {
          const have = skills[name] ?? 0;
          const ok = have >= n.level;
          return (
            <li key={name} className={counted ? (ok ? 'ok' : 'no') : ''}>
              <span className="grow">
                <b lang="en">{name}</b>
                <small>{t('hideout.skillsNeed', { level: n.level, where: n.where.join(', ') })}</small>
              </span>
              <Step sm value={have} max={MAX_SKILL_LEVEL} onChange={(v) => setSkill(name, v)} label={t('hideout.skillLevel', { skill: name })} />
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function Tile({ s }: { s: StationInfo }) {
  const { t } = useTranslation();
  const blocker = useBlockerText();
  const look = LOOK[s.status];
  return (
    <a className="stn" href={href('hideout', s.station.id)}>
      <StationPic station={s.station} />
      <b>{s.station.name}</b>
      <span className="pips" role="img" aria-label={t('hideout.levelOf', { current: s.current, max: s.max })}>
        {s.station.levels.map((l) => (
          <i key={l.level} className={l.level <= s.current ? 'on' : l.level === s.current + 1 ? 'nx' : ''} />
        ))}
        <span className="lvltxt">
          {s.current}/{s.max}
        </span>
      </span>
      <span className={`st ${look.cls}`}>
        <Ico n={look.icon} />
        {s.status === 'items'
          ? t('hideout.itemsLeft', { count: s.missingItems, n: num(s.missingItems), level: s.next?.level })
          : s.status === 'locked'
            ? s.blockers.length > 1
              ? t('hideout.needsMore', { what: blocker(s.blockers[0]), count: s.blockers.length - 1 })
              : t('hideout.needs', { what: blocker(s.blockers[0]) })
            : s.status === 'ready'
              ? t('hideout.canBuild', { level: s.next?.level })
              : t('hideout.maxed')}
      </span>
      {s.status === 'items' && <Bar p={s.totalItems ? 1 - s.missingItems / s.totalItems : 0} />}
    </a>
  );
}

function StationSheet({ s }: { s: StationInfo }) {
  const { t } = useTranslation();
  const setStationLevel = useStore((x) => x.setStationLevel);
  const later = s.station.levels.filter((l) => l.level > s.current + 1);
  return (
    <Sheet title={s.station.name} onClose={() => go('hideout')} head={<StationPic station={s.station} className="lg" />}>
      <div className="sec">
        <div className="lvlrow">
          <span className="lbl">{t('hideout.built')}</span>
          <div className="lvls" role="group" aria-label={t('hideout.built')}>
            {[0, ...s.station.levels.map((l) => l.level)].map((l) => (
              <button
                key={l}
                type="button"
                className={l === s.current ? 'cur' : l < s.current ? 'on' : ''}
                onClick={() => setStationLevel(s.station.id, l)}
                aria-pressed={l === s.current}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>
      {s.next ? (
        <Level level={s.next} next s={s} />
      ) : (
        <div className="empty">
          <h3>{t('hideout.maxed')}</h3>
          <p>{t('hideout.allBuilt')}</p>
        </div>
      )}
      {later.length > 0 && (
        <div className="sec">
          <h3>{t('hideout.later')}</h3>
          {later.map((l) => (
            <Level key={l.level} level={l} s={s} />
          ))}
        </div>
      )}
      <p className="note">
        <Ico n="info" className="sm" />
        {t('hideout.countNote')}
      </p>
    </Sheet>
  );
}

function Level({ level, next, s }: { level: HideoutLevel; next?: boolean; s: StationInfo }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const setCollected = useStore((x) => x.setCollected);
  const blocker = useBlockerText();
  const openProfile = () => useUI.getState().set({ sheet: 'profile' });
  return (
    <div className={`lvlcard${next ? ' next' : ''}`}>
      <h4>
        {t('hideout.level', { level: level.level })}
        <span className="grow" />
        <span className="chip out" title={t('hideout.buildTime', { time: shortDuration(level.constructionTime) })}>
          <Ico n="clock" />
          {shortDuration(level.constructionTime)}
        </span>
      </h4>
      {(level.stations.length > 0 || level.traders.length > 0 || level.skills.length > 0) && (
        <div className="tags">
          {level.stations.map((r) => {
            const ok = (p.hideout[r.stationId] ?? 0) >= r.level;
            return (
              <a key={r.stationId} className={`chip ${ok ? 'ok' : 'bad'}`} href={href('hideout', r.stationId)}>
                <Ico n={ok ? 'check' : 'lock'} />
                {t('hideout.stationReq', { station: m.stationName(r.stationId), level: r.level })}
              </a>
            );
          })}
          {level.traders.map((r) => {
            const ok = (p.traders[r.traderId] ?? 1) >= r.level;
            return (
              <button key={r.traderId} type="button" className={`chip ${ok ? 'ok' : 'bad'}`} title={t('hideout.traderReqTitle')} onClick={openProfile}>
                <Ico n={ok ? 'check' : 'lock'} />
                {t('hideout.traderReq', { trader: m.traderName(r.traderId), level: r.level })}
              </button>
            );
          })}
          {level.skills.map((r) => {
            const counted = Object.keys(p.skills).length > 0;
            const have = p.skills[r.name] ?? 0;
            const ok = have >= r.level;
            return (
              <button
                key={r.name}
                type="button"
                className={`chip ${counted ? (ok ? 'ok' : 'bad') : 'info'}`}
                title={counted ? t('hideout.skillHave', { level: have }) : t('hideout.skillTitle')}
                onClick={() => {
                  useHideoutFilter.getState().setSkills(true);
                  go('hideout');
                }}
              >
                <Ico n={counted ? (ok ? 'check' : 'lock') : 'info'} />
                {t('hideout.skillReq', { skill: r.name, level: r.level })}
              </button>
            );
          })}
        </div>
      )}
      {level.items.map((r) => {
        const key = needKey(r.item.id, r.foundInRaid);
        const have = p.items[key] ?? 0;
        const money = isCurrency(r.item);
        return (
          <div className={`need${!money && have >= r.count ? ' full' : ''}`} key={key}>
            <ItemIcon item={r.item} size={30} />
            <div>
              <div className="nm">
                <a href={href('items', r.item.id)}>{r.item.name}</a> {r.foundInRaid && <Fir />}
              </div>
              {money && <div className="src">{num(r.count)}</div>}
            </div>
            {!money && (
              <span className="cnt">
                {next && (
                  <Step sm value={Math.min(have, r.count)} max={r.count} onChange={(v) => setCollected(key, v)} label={r.item.name} />
                )}
                <span className="of">
                  {Math.min(have, r.count)}
                  <small>/{r.count}</small>
                </span>
              </span>
            )}
          </div>
        );
      })}
      {next && (
        <div className="lvlact">
          <button
            type="button"
            className="btn pri"
            disabled={s.status === 'locked'}
            onClick={() => buildLevel(m, s.station.id)}
            title={s.status === 'locked' ? t('hideout.needs', { what: s.blockers.map(blocker).join(', ') }) : undefined}
          >
            <Ico n="hideout" />
            {s.status === 'ready' ? t('hideout.build', { level: level.level }) : t('hideout.markBuilt', { level: level.level })}
          </button>
        </div>
      )}
    </div>
  );
}
