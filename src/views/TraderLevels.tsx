import { useTranslation } from 'react-i18next';
import { Seg } from '../components/controls.tsx';
import type { Trader } from '../data/types.ts';

interface Props {
  rows: { trader: Trader; max: number }[];
  levels: Record<string, number>;
  onChange: (traderId: string, level: number) => void;
}

export function TraderLevels({ rows, levels, onChange }: Props) {
  const { t } = useTranslation();
  if (!rows.length) return null;
  return (
    <div className="tl">
      <h4 id="trader-levels">{t('quests.traderLevels')}</h4>
      <p className="sub">{t('quests.traderLevelsHint')}</p>
      <ul aria-labelledby="trader-levels">
        {rows.map(({ trader, max }) => (
          <li key={trader.id}>
            <span className="nm">{trader.name}</span>
            <Seg
              small
              label={t('quests.traderLevel', { trader: trader.name })}
              value={String(Math.min(max, levels[trader.id] ?? 1))}
              onChange={(value) => onChange(trader.id, Number(value))}
              options={Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
