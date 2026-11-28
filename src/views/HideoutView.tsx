import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Stepper } from '../components/controls.tsx';
import { WikiDiffs } from '../components/wiki.tsx';
import type { GameData } from '../data/types.ts';
import type { Lookups } from '../data/useGameData.ts';
import { stationState } from '../domain/hideout.ts';
import { hideoutNeeds, needTotals, type HideoutScope } from '../domain/items.ts';
import { useFormat } from '../format.ts';
import { useProfile, useStore } from '../state/store.ts';
import { ItemsList } from './ItemsList.tsx';

export function HideoutView({ data, lookups }: { data: GameData; lookups: Lookups }) {
  const { t } = useTranslation();
  const format = useFormat();
  const profile = useProfile();
  const setStationLevel = useStore((s) => s.setStationLevel);
  const [scope, setScope] = useState<HideoutScope>('next');

  const next = useMemo(() => hideoutNeeds(data.hideout, profile.hideout, 'next'), [data.hideout, profile.hideout]);
  const all = useMemo(() => hideoutNeeds(data.hideout, profile.hideout, 'all'), [data.hideout, profile.hideout]);
  const totals = { next: needTotals(next, profile.items), all: needTotals(all, profile.items) };
  const diffsOf = (stationId: string, level: number) =>
    data.wiki?.hideout.find((h) => h.stationId === stationId && h.level === level)?.diffs;
  // The seasonal snapshot drops found-in-raid from the hideout when the wiki says so.
  const noFir =
    data.meta.mode === 'seasonal' && !data.hideout.some((s) => s.levels.some((l) => l.items.some((i) => i.foundInRaid)));

  return (
    <div className="hv">
      <div>
        <header className="vh">
          <h2>{t('hideout.title')}</h2>
          <p className="lede">{t('hideout.intro')}</p>
          {noFir && <p className="lede">{t('hideout.seasonalNoFir')}</p>}
        </header>
        <div className="hs">
          {data.hideout.map((station) => {
            const s = stationState(station, data.hideout, profile.hideout);
            const level = s.next;
            return (
              <article key={station.id} className={level && s.missing.length === 0 ? 'st can' : 'st'}>
                <header>
                  <h3>{station.name}</h3>
                  <Stepper
                    small
                    value={s.current}
                    min={0}
                    max={s.max}
                    label={t('hideout.levelOf', { current: s.current, max: s.max })}
                    lessLabel={t('hideout.levelDown', { station: station.name })}
                    moreLabel={t('hideout.levelUp', { station: station.name })}
                    onChange={(n) => setStationLevel(station.id, n)}
                  />
                </header>
                <p className="nx">
                  <span>{s.current === 0 ? t('hideout.notBuilt') : t('hideout.levelOf', { current: s.current, max: s.max })}</span>
                  {level ? (
                    <span className="mx">{t('hideout.next', { level: level.level })}</span>
                  ) : (
                    <span className="mx">{t('hideout.maxed')}</span>
                  )}
                </p>
                {level && (
                  <>
                    <ul className="req">
                      {level.items.map((req) => {
                        const key = req.foundInRaid ? `${req.item.id}:fir` : req.item.id;
                        const ok = (profile.items[key] ?? 0) >= req.count;
                        return (
                          <li key={key} className={ok ? 'ok' : undefined}>
                            <span>
                              {req.item.name}
                              {req.foundInRaid && (
                                <abbr className="fir" title={t('quests.firTitle')}>
                                  {t('quests.fir')}
                                </abbr>
                              )}
                            </span>
                            <span className="ct">{format.number(req.count)}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="chr">
                      {level.stations.map((req) => (
                        <span
                          key={req.stationId}
                          className={s.missing.some((m) => m.stationId === req.stationId) ? 'chip no' : 'chip ok'}
                        >
                          {t('hideout.stationReq', { station: lookups.stationName(req.stationId), level: req.level })}
                        </span>
                      ))}
                      {level.traders.map((req) => (
                        <span
                          key={req.traderId}
                          className={(profile.traders[req.traderId] ?? 1) >= req.level ? 'chip ok' : 'chip no'}
                          title={t('hideout.traderReqTitle')}
                        >
                          {t('hideout.traderReq', { trader: lookups.traderName(req.traderId), level: req.level })}
                        </span>
                      ))}
                      {level.skills.map((req) => (
                        <span key={req.name} className="chip un">
                          {t('hideout.skillReq', { skill: req.name, level: req.level })}
                        </span>
                      ))}
                    </div>
                    <div className="sf">
                      {level.constructionTime > 0 && (
                        <span className="mute">{t('hideout.buildTime', { time: format.duration(level.constructionTime) })}</span>
                      )}
                      <button
                        type="button"
                        className="btn sm"
                        disabled={s.missing.length > 0}
                        onClick={() => setStationLevel(station.id, level.level)}
                      >
                        {t('hideout.build', { level: level.level })}
                      </button>
                    </div>
                    <WikiDiffs diffs={diffsOf(station.id, level.level)} hint={t('wiki.listHint')} />
                  </>
                )}
              </article>
            );
          })}
        </div>
      </div>

      <aside className="shop">
        <div className="fig" role="group" aria-label={t('hideout.showList')}>
          {(['next', 'all'] as const).map((key) => (
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => setScope(key)}>
              <span>{key === 'next' ? t('hideout.nextTitle') : t('hideout.allTitle')}</span>
              <b>{format.number(totals[key].missing)}</b>
              <span>{t('hideout.leftLabel', { count: totals[key].missing })}</span>
              <span>{t('hideout.ofTotal', { total: format.number(totals[key].total), kinds: totals[key].kinds })}</span>
            </button>
          ))}
        </div>
        <h3>{scope === 'next' ? t('hideout.listNext') : t('hideout.listAll')}</h3>
        <ItemsList needs={scope === 'next' ? next : all} lookups={lookups} />
      </aside>
    </div>
  );
}
