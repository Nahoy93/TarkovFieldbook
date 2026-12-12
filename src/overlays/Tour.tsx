/**
 * What is new in the redesign, for players who used the app before: each part with a link that
 * shows it. A small button offers it until the card has been opened and closed once (or hidden);
 * the settings open it again.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { Ico } from '../app/icons.tsx';
import { go, useRoute } from '../app/route.ts';
import { markNewsSeen, newsSeen } from '../app/news.ts';
import { useUI } from '../app/ui.tsx';
import { useFormat } from '../format.ts';

type NewsId = 'overview' | 'quests' | 'map' | 'hideout' | 'items' | 'search' | 'import' | 'styles';

const ITEMS: { id: NewsId; run: () => void }[] = [
  { id: 'overview', run: () => go('overview') },
  { id: 'quests', run: () => go('quests') },
  { id: 'map', run: () => go('map') },
  { id: 'hideout', run: () => go('hideout') },
  { id: 'items', run: () => go('items') },
  { id: 'search', run: () => useUI.getState().set({ palette: true, tour: false }) },
  { id: 'import', run: () => useUI.getState().set({ sheet: 'import', tour: false }) },
  { id: 'styles', run: () => useUI.getState().set({ sheet: 'settings', tour: false }) },
];

export default function Tour() {
  const { t } = useTranslation();
  const m = useM();
  const format = useFormat();
  const route = useRoute();
  const open = useUI((s) => s.tour);
  const set = useUI((s) => s.set);
  const [seen, setSeen] = useState<Set<NewsId>>(new Set());
  const [offered, setOffered] = useState(() => !newsSeen());
  const close = () => {
    set({ tour: false });
    markNewsSeen();
    setOffered(false);
  };
  // The button would cover the map's own controls.
  if (!open && (!offered || route.page === 'map')) return null;
  return (
    <div className="tour">
      {open && (
        <div className="float tourcard" role="dialog" aria-label={t('tour.title')}>
          <h3>{t('tour.title')}</h3>
          <p className="intro">{t('tour.intro')}</p>
          <ol>
            {ITEMS.map((it, i) => (
              <li key={it.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSeen(new Set(seen).add(it.id));
                    it.run();
                  }}
                >
                  <span className="n">{seen.has(it.id) ? <Ico n="check" className="sm" /> : i + 1}</span>
                  <b>{t(`tour.items.${it.id}.title`)}</b>
                  <small>{t(`tour.items.${it.id}.text`)}</small>
                </button>
              </li>
            ))}
          </ol>
          <footer>{t('tour.footer', { date: format.date(m.b.data.meta.fetchedAt) })}</footer>
        </div>
      )}
      <div className="tourrow">
        <button type="button" className="tourbtn" onClick={() => (open ? close() : set({ tour: true }))} aria-expanded={open}>
          <Ico n={open ? 'close' : 'sparkle'} />
          <span>{open ? t('tour.close') : t('tour.title')}</span>
        </button>
        {!open && (
          <button type="button" className="tourx" onClick={close} aria-label={t('tour.dismiss')} title={t('tour.dismiss')}>
            <Ico n="close" className="sm" />
          </button>
        )}
      </div>
    </div>
  );
}
