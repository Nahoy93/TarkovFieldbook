/**
 * Items: one list of everything to collect for quests and the hideout, counted together, with
 * counters; beside it, "keep or sell?": any item, and what still needs it.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { Ico } from '../app/icons.tsx';
import { fold, keepInfo, needKey } from '../app/model.ts';
import { go, href } from '../app/route.ts';
import { Bar, Fir, ItemIcon, Seg, Step } from '../app/ui.tsx';
import type { ItemRef } from '../data/types.ts';
import { isCurrency, type ItemNeed } from '../domain/items.ts';
import { num } from '../format.ts';
import { useStore } from '../state/store.ts';

type Scope = 'next' | 'all';
type Source = 'any' | 'task' | 'hideout';

export default function Items({ id }: { id?: string }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const setCollected = useStore((s) => s.setCollected);
  const [scope, setScope] = useState<Scope>('next');
  const [source, setSource] = useState<Source>('any');
  const [fir, setFir] = useState(false);
  const [q, setQ] = useState('');
  const all = scope === 'next' ? m.needsNext : m.needsAll;
  const words = fold(q).split(' ').filter(Boolean);
  const keep = (n: ItemNeed) => {
    if (fir && !n.foundInRaid) return false;
    if (source !== 'any' && !n.sources.some((s) => s.kind === source)) return false;
    if (words.length) {
      const text = fold(`${n.item.name} ${n.item.shortName ?? ''} ${n.alternatives.map((a) => a.name).join(' ')}`);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  };
  const shown = all.filter((n) => !isCurrency(n.item) && keep(n));
  const money = all.filter((n) => isCurrency(n.item) && keep(n));
  const missing = shown.filter((n) => (p.items[n.key] ?? 0) < n.count);
  const full = shown.filter((n) => (p.items[n.key] ?? 0) >= n.count);
  const left = missing.reduce((s, n) => s + n.count - (p.items[n.key] ?? 0), 0);

  const where = (n: ItemNeed) => {
    const names = n.sources.map((s) =>
      s.kind === 'task' ? m.taskName(s.taskId) : t('items.sourceStation', { station: m.stationName(s.stationId), level: s.level }),
    );
    return [...new Set(names)].join(' · ');
  };

  const row = (n: ItemNeed) => {
    const have = p.items[n.key] ?? 0;
    const done = have >= n.count;
    return (
      <div className={`irow${done ? ' full' : ''}`} key={n.key}>
        <ItemIcon item={n.item} size={36} />
        <div className="iname">
          <div className="nl">
            <a className="nm lnk" href={href('items', n.item.id)}>
              {n.item.name}
              {n.alternatives.length > 0 && <small> {t('items.orOthers', { count: n.alternatives.length })}</small>}
            </a>
            {n.foundInRaid && <Fir />}
          </div>
          <div className="src">{where(n)}</div>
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
  };

  return (
    <div className="page">
      <div className="ph">
        <div className="grow">
          <h2>{t('items.left', { count: left, n: num(left) })}</h2>
          <p>{t('items.intro')}</p>
        </div>
      </div>
      <div className="ilay">
        <div>
          <div className="qtools itools">
            <div className="r">
              <label className="fld">
                <Ico n="search" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('items.search')} aria-label={t('items.search')} />
              </label>
              <Seg
                label={t('items.scope')}
                value={scope}
                onChange={setScope}
                options={[
                  { id: 'next', label: t('items.scopeNext') },
                  { id: 'all', label: t('items.scopeAll') },
                ]}
              />
            </div>
            <div className="r">
              <Seg
                label={t('items.source')}
                value={source}
                onChange={setSource}
                options={[
                  { id: 'any', label: t('items.sourceAny') },
                  { id: 'task', label: t('nav.quests') },
                  { id: 'hideout', label: t('nav.hideout') },
                ]}
              />
              <button type="button" className="fchip" aria-pressed={fir} onClick={() => setFir(!fir)}>
                {t('items.firOnly')}
              </button>
            </div>
          </div>
          <p className="hint">{scope === 'next' ? t('items.scopeNextHint') : t('items.scopeAllHint')}</p>
          <div className="isec">
            <h3>{t('items.missing')}</h3>
            <span className="chip warn">{missing.length}</span>
          </div>
          <div className="itable">{missing.map(row)}</div>
          {!missing.length && (
            <div className="empty">
              <h3>{t('items.allCollected')}</h3>
              <p>{t('items.allCollectedHint')}</p>
            </div>
          )}
          {money.length > 0 && (
            <p className="hint">
              {t('items.money', { list: money.map((n) => `${num(n.count)} ${n.item.name.toLowerCase()}`).join(' · ') })}
            </p>
          )}
          {full.length > 0 && (
            <>
              <div className="isec">
                <h3>{t('items.done')}</h3>
                <span className="chip ok">{full.length}</span>
              </div>
              <div className="itable">{full.map(row)}</div>
            </>
          )}
        </div>
        <Keep id={id ?? missing[0]?.item.id} />
      </div>
    </div>
  );
}

function Keep({ id }: { id?: string }) {
  const { t } = useTranslation();
  const m = useM();
  const p = m.profile;
  const [q, setQ] = useState('');
  const all = useMemo(() => [...m.items.values()].sort((a, b) => a.name.localeCompare(b.name)), [m.items]);
  // Names that start with what was typed first, then names with words that do, then the rest.
  const hits = useMemo(() => {
    const words = fold(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    const typed = words.join(' ');
    const rank = (i: ItemRef) => {
      const name = fold(i.name);
      if (name.startsWith(typed) || fold(i.shortName ?? '') === typed) return 0;
      const parts = name.split(' ');
      return words.every((w) => parts.some((p) => p.startsWith(w))) ? 1 : 2;
    };
    return all
      .filter((i) => words.every((w) => fold(`${i.name} ${i.shortName ?? ''}`).includes(w)))
      .map((i) => ({ i, r: rank(i) }))
      .sort((a, b) => a.r - b.r)
      .slice(0, 8)
      .map((x) => x.i);
  }, [all, q]);
  const item = id ? m.items.get(id) : undefined;
  const counted = item ? (p.items[needKey(item.id, false)] ?? 0) + (p.items[needKey(item.id, true)] ?? 0) : 0;
  return (
    <aside className="keep">
      <section className="card">
        <header>
          <h3>{t('items.keepTitle')}</h3>
        </header>
        <div className="bd">
          <label className="fld">
            <Ico n="search" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('items.keepSearch')} aria-label={t('items.keepSearchLabel')} />
          </label>
          {hits.length > 0 && (
            <div className="res">
              {hits.map((i) => (
                <button
                  key={i.id}
                  type="button"
                  className={i.id === id ? 'on' : ''}
                  onClick={() => {
                    setQ('');
                    go('items', i.id);
                  }}
                >
                  <ItemIcon item={i} size={28} />
                  <span className="grow">{i.name}</span>
                  <KeepLine item={i} />
                </button>
              ))}
            </div>
          )}
          {item ? <Verdict item={item} /> : <p className="mut">{t('items.keepHint')}</p>}
          {item && counted > 0 && <p className="mut counted">{t('items.counted', { n: num(counted) })}</p>}
        </div>
      </section>
    </aside>
  );
}

/** "Keep 3", "Keep (key)" or "Sell", in one line: for search results. */
export function KeepLine({ item }: { item: ItemRef }) {
  const { t } = useTranslation();
  const m = useM();
  const k = keepInfo(m, item.id);
  const keep = k.uses.length > 0;
  return (
    <span className={`keepline ${keep ? 'yes' : 'no'}`}>
      {keep ? (k.total ? t('items.keepN', { n: num(k.total) }) : t('items.keepKey')) : t('items.sell')}
      {k.fir > 0 && ` · ${t('common.fir')}`}
    </span>
  );
}

function Verdict({ item }: { item: ItemRef }) {
  const { t } = useTranslation();
  const m = useM();
  const k = keepInfo(m, item.id);
  const keep = k.uses.length > 0;
  return (
    <div className={`verdict ${keep ? 'yes' : 'no'}`}>
      <div className="vhead">
        <ItemIcon item={item} size={52} />
        <div>
          <h3>{item.name}</h3>
          <span className="big">{keep ? (k.total ? t('items.keepCount', { n: num(k.total) }) : t('items.keepIt')) : t('items.sellOrUse')}</span>
        </div>
      </div>
      {keep ? (
        <>
          {k.fir > 0 && (
            <p className="note">
              <Fir /> {t('items.firCount', { n: num(k.fir) })}
            </p>
          )}
          <ul className="uses">
            {k.uses.map((u) => (
              <li key={`${u.kind}:${u.id}:${u.label}`}>
                <Ico n={u.kind === 'hideout' ? 'hideout' : u.kind === 'key' ? 'key' : 'quests'} className="sm" />
                <span className="grow">
                  <a className="lnk" href={u.kind === 'hideout' ? href('hideout', u.id) : href('quests', u.id)}>
                    {u.label}
                  </a>
                  {u.kind !== 'hideout' && (
                    <small>
                      {[u.traderId && m.traderName(u.traderId), u.kind === 'key' && t('items.useKey'), u.locked && t('items.useLocked')]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </span>
                {u.kind !== 'key' && <span className="x">×{u.count}</span>}
                {u.fir && <Fir />}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mut">{t('items.noUse')}</p>
      )}
    </div>
  );
}
