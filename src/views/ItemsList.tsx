import { useTranslation } from 'react-i18next';
import { Check, Stepper } from '../components/controls.tsx';
import type { Lookups } from '../data/useGameData.ts';
import { isCurrency, type ItemNeed } from '../domain/items.ts';
import { useFormat } from '../format.ts';
import { useProfile, useStore } from '../state/store.ts';

const MAX_SOURCES = 4;

/** Needed items with a collected count for each. Used by the hideout and items views. */
export function ItemsList({ needs, lookups, hideDone = false }: { needs: ItemNeed[]; lookups: Lookups; hideDone?: boolean }) {
  const { t } = useTranslation();
  const format = useFormat();
  const collected = useProfile().items;
  const setCollected = useStore((s) => s.setCollected);

  const rows = hideDone ? needs.filter((n) => (collected[n.key] ?? 0) < n.count) : needs;
  if (rows.length === 0) return <p className="empty">{t('items.empty')}</p>;

  return (
    <ul className="sl">
      {rows.map((need) => {
        const have = collected[need.key] ?? 0;
        const done = have >= need.count;
        const name = need.item.name;
        const sources = need.sources.map((s) =>
          s.kind === 'hideout'
            ? t('items.sourceStation', { station: lookups.stationName(s.stationId), level: s.level })
            : lookups.taskName(s.taskId),
        );
        const unique = [...new Set(sources)];
        return (
          <li key={need.key} className={done ? 'si done' : 'si'}>
            <div className="sr1">
              <span className="ico" aria-hidden="true">
                {need.item.icon ? <img src={need.item.icon} alt="" loading="lazy" /> : (need.item.shortName ?? name).slice(0, 3)}
              </span>
              <span className="nm">
                {name}
                {need.foundInRaid && (
                  <abbr className="fir" title={t('quests.firTitle')}>
                    {t('quests.fir')}
                  </abbr>
                )}
                {need.alternatives.length > 0 && (
                  <small className="alt"> {t('items.orOthers', { count: need.alternatives.length })}</small>
                )}
              </span>
              {isCurrency(need.item) ? (
                <span className="need">{format.number(need.count)}</span>
              ) : (
                <>
                  <Stepper
                    small
                    value={have}
                    min={0}
                    label={t('items.count', { name })}
                    lessLabel={t('items.less', { name })}
                    moreLabel={t('items.more', { name })}
                    onChange={(n) => setCollected(need.key, n)}
                  />
                  <span className="need">/ {format.number(need.count)}</span>
                </>
              )}
              <Check
                checked={done}
                label={t('items.collected', { name })}
                onChange={(checked) => setCollected(need.key, checked ? need.count : 0)}
              />
            </div>
            <p className="sr2">
              {unique.slice(0, MAX_SOURCES).join(' · ')}
              {unique.length > MAX_SOURCES && ' …'}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
