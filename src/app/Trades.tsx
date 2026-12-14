/**
 * Crafts, trades and the places an item is found (items.json), as the items page and a station's
 * panel show them: what each takes, and what still holds it back for the player.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import type { Barter, Craft, ItemRef, TradeItem, TradeUnlock } from '../data/types.ts';
import { canBarter, canCraft, questsOpen, tradeIndex } from '../domain/trades.ts';
import { num, useFormat } from '../format.ts';
import { Ico } from './icons.tsx';
import { itemById } from './model.ts';
import { href } from './route.ts';
import { Av, ItemIcon } from './ui.tsx';

/** What still holds a craft or trade back that the app tracks: the station's or trader's level, and quests. */
function useLocks() {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const quests = (u: TradeUnlock | undefined) => {
    if (!u?.taskIds?.length || questsOpen(u, p)) return [];
    const names = u.taskIds.map(m.taskName).join(` ${t('trades.or')} `);
    return [t(u.status === 'active' ? 'trades.lockAccept' : 'trades.lockQuest', { quest: names })];
  };
  return {
    craft: (c: Craft) => [
      ...((p.hideout[c.stationId] ?? 0) < (c.level ?? 1) ? [t('hideout.stationReq', { station: m.stationName(c.stationId), level: c.level ?? 1 })] : []),
      ...quests(c.unlock),
    ],
    barter: (b: Barter) => [
      ...((p.traders[b.traderId] ?? 1) < b.level ? [t('hideout.traderReq', { trader: m.traderName(b.traderId), level: b.level })] : []),
      ...quests(b.unlock),
    ],
  };
}

/** The items a craft or trade takes, as small icons with their counts. A tool is given back. */
export function TradeNeeds({ needs }: { needs: TradeItem[] }) {
  const { t } = useTranslation();
  const m = useM();
  return (
    <span className="tneeds">
      {needs.map((n) => {
        const item = itemById(m, n.id);
        const label = n.tool ? t('trades.tool', { name: item.name }) : `${item.name} ×${num(n.count)}`;
        return (
          <a key={n.id} href={href('items', n.id)} className={n.tool ? 'tool' : undefined} title={label} aria-label={label}>
            <ItemIcon item={item} size={24} />
            {n.tool ? <Ico n="wrench" className="sm" /> : <small>×{num(n.count)}</small>}
          </a>
        );
      })}
    </span>
  );
}

/**
 * Whether the player can use it now: ✓, or what holds it back. A story chapter and the wiki's own
 * words (English) are not tracked, so they are shown as they are.
 */
function TradeState({ locks, unlock }: { locks: string[]; unlock?: TradeUnlock }) {
  const { t } = useTranslation();
  const what = [...locks, ...(unlock?.chapter ? [t('trades.chapter', { chapter: unlock.chapter })] : [])];
  const note = unlock?.note;
  const state = locks.length ? 'no' : what.length || note ? 'maybe' : 'ok';
  return (
    <small className={`tstate ${state}`}>
      <Ico n={state === 'no' ? 'lock' : state === 'maybe' ? 'info' : 'check'} className="sm" />
      <span>
        {what.length > 0 && t('trades.needs', { what: what.join(' · ') })}
        {!what.length && !note && t('trades.open')}
        {note && (
          <>
            {what.length > 0 && ' · '}
            {t('trades.note')} <span lang="en">{note}</span>
          </>
        )}
      </span>
    </small>
  );
}

/**
 * A craft: the station and its level (or, in a station's panel, what it makes) with its time, then
 * what it takes, then what holds it back. A station's panel leaves out the ✓: its button says it.
 */
export function CraftRow({ craft: c, byStation, action }: { craft: Craft; byStation?: boolean; action?: ReactNode }) {
  const { t } = useTranslation();
  const f = useFormat();
  const m = useM();
  const locks = useLocks().craft(c);
  const gives = itemById(m, c.gives.id);
  const where = c.level ? t('hideout.stationReq', { station: m.stationName(c.stationId), level: c.level }) : m.stationName(c.stationId);
  const quiet = byStation && !locks.length && !c.unlock?.chapter && !c.unlock?.note;
  return (
    <li className={locks.length ? 'locked' : undefined}>
      {byStation ? <ItemIcon item={gives} size={30} /> : <Ico n="hideout" className="sm" />}
      <span className="grow">
        <span className="thead">
          <a className="lnk" href={byStation ? href('items', gives.id) : href('hideout', c.stationId)}>
            {byStation ? gives.name : where}
            {byStation && c.gives.count > 1 && <b className="x"> ×{num(c.gives.count)}</b>}
          </a>
          {c.time !== undefined && (
            <small>
              <Ico n="clock" className="sm" />
              {f.duration(c.time)}
            </small>
          )}
          {c.power && (
            <small title={t('trades.powerTitle')}>
              <Ico n="zap" className="sm" />
              {t('trades.power')}
            </small>
          )}
        </span>
        <TradeNeeds needs={c.needs} />
        {!quiet && <TradeState locks={locks} unlock={c.unlock} />}
      </span>
      {!byStation && c.gives.count > 1 && <span className="x">×{num(c.gives.count)}</span>}
      {action}
    </li>
  );
}

/** A trade: the trader and the loyalty level, and what it takes. */
export function BarterRow({ barter: b }: { barter: Barter }) {
  const { t } = useTranslation();
  const m = useM();
  const locks = useLocks().barter(b);
  return (
    <li className={locks.length ? 'locked' : undefined}>
      <Av trader={m.trader.get(b.traderId)} size={30} />
      <span className="grow">
        <span className="thead">
          <b>{t('hideout.traderReq', { trader: m.traderName(b.traderId), level: b.level })}</b>
        </span>
        <TradeNeeds needs={b.needs} />
        <TradeState locks={locks} unlock={b.unlock} />
      </span>
      {b.gives.count > 1 && <span className="x">×{num(b.gives.count)}</span>}
    </li>
  );
}

/**
 * How to get an item: where its wiki page says it is found, and the crafts and trades that give it,
 * those the player can use first. Nothing when items.json could not be read.
 */
export function GetIt({ item }: { item: ItemRef }) {
  const { t } = useTranslation();
  const m = useM();
  const info = m.b.itemInfo;
  if (!info.fetchedAt) return null;
  const index = tradeIndex(info);
  const found = info.found[item.id] ?? [];
  // Those the player can use first; otherwise by level, as the index keeps them.
  const usable = <T,>(list: T[] | undefined, can: (x: T) => boolean) => [...(list ?? [])].sort((a, b) => Number(can(b)) - Number(can(a)));
  const crafts = usable(index.crafts.get(item.id), (c) => canCraft(c, m.profile));
  const barters = usable(index.barters.get(item.id), (b) => canBarter(b, m.profile));
  return (
    <div className="getit">
      <h4>{t('trades.title')}</h4>
      {!found.length && !crafts.length && !barters.length && <p className="mut">{t('trades.none')}</p>}
      {found.length > 0 && (
        <div className="foundin">
          <b>{t('trades.found')}</b>
          <span className="tags">
            {found.map((place) => (
              <span key={place} className="chip out" lang="en">
                {place}
              </span>
            ))}
          </span>
        </div>
      )}
      {crafts.length > 0 && (
        <>
          <b>{t('trades.crafts')}</b>
          <ul className="uses trades">
            {crafts.map((c, i) => (
              <CraftRow key={i} craft={c} />
            ))}
          </ul>
        </>
      )}
      {barters.length > 0 && (
        <>
          <b>{t('trades.barters')}</b>
          <ul className="uses trades">
            {barters.map((b, i) => (
              <BarterRow key={i} barter={b} />
            ))}
          </ul>
        </>
      )}
      <p className="hint">{t('trades.source')}</p>
    </div>
  );
}
