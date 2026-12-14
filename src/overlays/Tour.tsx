/**
 * What is new in the redesign, for players who used the app before: each part with a link that
 * shows it. The top bar's news button opens it (with a dot until it has been read); the settings
 * open it again.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { Ico } from '../app/icons.tsx';
import { go } from '../app/route.ts';
import { closeTour } from '../app/news.ts';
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
  const open = useUI((s) => s.tour);
  const [seen, setSeen] = useState<Set<NewsId>>(new Set());
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      if (e.key === 'Escape' && !ui.palette && !ui.sheet && !ui.lightbox && !ui.keys) closeTour();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [open]);
  if (!open) return null;
  return (
    <div className="float tourcard" role="dialog" aria-labelledby="tour-title">
      <div className="hd">
        <h3 id="tour-title">{t('tour.title')}</h3>
        <button type="button" className="btn ghost ic sm" onClick={closeTour} aria-label={t('tour.close')} title={t('tour.close')}>
          <Ico n="close" className="sm" />
        </button>
      </div>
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
  );
}
