/** One item to collect, with its counter: the items page and the Kappa and Lightkeeper planner share it. */
import { useTranslation } from 'react-i18next';
import { href } from './route.ts';
import { Bar, Fir, ItemIcon, Step } from './ui.tsx';
import { isTextItem, type ItemNeed } from '../domain/items.ts';
import { useProfile, useStore } from '../state/store.ts';

export default function NeedRow({ need: n, sub }: { need: ItemNeed; sub: string }) {
  const { t } = useTranslation();
  const p = useProfile();
  const setCollected = useStore((s) => s.setCollected);
  const have = p.items[n.key] ?? 0;
  const done = have >= n.count;
  // A hand-over that names no item has no item page: its words are the name.
  const text = isTextItem(n.item);
  return (
    <div className={`irow${done ? ' full' : ''}`}>
      <ItemIcon item={n.item} size={36} />
      <div className="iname">
        <div className="nl">
          {text ? (
            <span className="nm" lang="en">
              {n.item.name}
            </span>
          ) : (
            <a className="nm lnk" href={href('items', n.item.id)}>
              {n.item.name}
              {n.alternatives.length > 0 && <small> {t('items.orOthers', { count: n.alternatives.length })}</small>}
            </a>
          )}
          {n.foundInRaid && <Fir />}
        </div>
        <div className="src">{sub}</div>
      </div>
      <div className="prog">
        <Bar p={have / n.count} ok={done} />
      </div>
      <span className="cnt">
        <Step sm value={Math.min(have, n.count)} max={n.count} onChange={(v) => setCollected(n.key, v)} label={n.item.name} />
        <button
          type="button"
          className="of"
          aria-pressed={done}
          aria-label={`${Math.min(have, n.count)}/${n.count} · ${t('items.collected', { name: n.item.name })}`}
          title={t('items.collectedTitle')}
          onClick={() => setCollected(n.key, done ? 0 : n.count)}
        >
          {Math.min(have, n.count)}
          <small>/{n.count}</small>
        </button>
      </span>
    </div>
  );
}
