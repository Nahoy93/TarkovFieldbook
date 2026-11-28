import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Seg, Toggle } from '../components/controls.tsx';
import type { GameData } from '../data/types.ts';
import type { Lookups } from '../data/useGameData.ts';
import { combineNeeds, hideoutNeeds, needTotals, questNeeds, type HideoutScope, type QuestScope } from '../domain/items.ts';
import { computeTaskStates, isForFaction } from '../domain/quests.ts';
import { useProfile } from '../state/store.ts';
import { ItemsList } from './ItemsList.tsx';

export function ItemsView({ data, lookups }: { data: GameData; lookups: Lookups }) {
  const { t } = useTranslation();
  const profile = useProfile();
  const [hideout, setHideout] = useState<HideoutScope | 'off'>('next');
  const [quests, setQuests] = useState<QuestScope | 'off'>('available');
  const [hideDone, setHideDone] = useState(false);
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search.trim().toLowerCase());

  const needs = useMemo(() => {
    const tasks = data.tasks.filter((task) => isForFaction(task, profile.faction));
    const states = computeTaskStates(tasks, profile);
    return combineNeeds(
      hideout === 'off' ? [] : hideoutNeeds(data.hideout, profile.hideout, hideout),
      quests === 'off' ? [] : questNeeds(tasks, states, quests),
    );
  }, [data, profile, hideout, quests]);

  const shown = query ? needs.filter((n) => n.item.name.toLowerCase().includes(query)) : needs;
  const totals = needTotals(needs, profile.items);

  return (
    <div className="iv">
      <header className="vh">
        <h2>{t('items.title')}</h2>
        <p className="lede">{t('items.intro')}</p>
      </header>
      <div className="ifl">
        <div>
          <h4>{t('items.hideout')}</h4>
          <Seg
            small
            label={t('items.hideout')}
            value={hideout}
            onChange={setHideout}
            options={[
              { value: 'next', label: t('items.hideoutNext') },
              { value: 'all', label: t('items.hideoutAll') },
              { value: 'off', label: t('items.off') },
            ]}
          />
        </div>
        <div>
          <h4>{t('items.quests')}</h4>
          <Seg
            small
            label={t('items.quests')}
            value={quests}
            onChange={setQuests}
            options={[
              { value: 'available', label: t('items.questsAvailable') },
              { value: 'remaining', label: t('items.questsRemaining') },
              { value: 'off', label: t('items.off') },
            ]}
          />
        </div>
        <input
          type="search"
          value={search}
          placeholder={t('items.search')}
          aria-label={t('items.search')}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Toggle checked={hideDone} label={t('items.hideDone')} onChange={setHideDone} />
      </div>
      <p className="cnt-line">{t('items.totals', { ...totals })}</p>
      <ItemsList needs={shown} lookups={lookups} hideDone={hideDone} />
    </div>
  );
}
