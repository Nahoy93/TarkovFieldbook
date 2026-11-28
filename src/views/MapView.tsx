import { useTranslation } from 'react-i18next';
import { SeasonalNotes, WikiDiffs } from '../components/wiki.tsx';
import type { GameData } from '../data/types.ts';
import { useFormat } from '../format.ts';

/** Placeholder until the interactive map: shows the map data the snapshot already has. */
export function MapView({ data }: { data: GameData }) {
  const { t } = useTranslation();
  const format = useFormat();

  return (
    <div className="mpv">
      <header className="vh">
        <h2>{t('map.title')}</h2>
        <p className="lede">{t('map.comingSoon')}</p>
      </header>
      <div className="mcards">
        {data.maps.map((map) => {
          const extracts = (faction: string) => map.extracts.filter((e) => e.faction === faction).length;
          const quests = data.tasks.filter(
            (task) => task.mapId === map.id || task.objectives.some((o) => o.mapIds.includes(map.id)),
          ).length;
          const rows: [string, string][] = [
            [
              t('map.extracts'),
              `${t('map.pmc')} ${extracts('pmc')} · ${t('map.scav')} ${extracts('scav')} · ${t('map.shared')} ${extracts('shared')}`,
            ],
            [t('map.transits'), map.transits.map((tr) => tr.name).join(', ') || t('map.none')],
            [
              t('map.bosses'),
              map.bosses.map((b) => t('map.chance', { name: b.name, chance: format.percent(b.chance) })).join(', ') ||
                t('map.none'),
            ],
            [t('map.locks'), String(map.locks.length)],
            [t('map.stashes'), String(map.stashes.length)],
            [t('map.hazards'), String(map.hazards.length)],
            [t('map.btr'), String(map.btrStops.length)],
          ];
          return (
            <article key={map.id} className="mc">
              <header>
                <h3>{map.name}</h3>
                <span className="mute">
                  {[
                    map.players && t('map.players', { players: map.players }),
                    map.raidDuration && t('map.duration', { minutes: map.raidDuration }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </header>
              {map.description && <p className="mdesc">{map.description}</p>}
              <dl>
                {rows.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <SeasonalNotes notes={map.notes} />
              <p className="mute">{t('map.quests', { count: quests })}</p>
              <WikiDiffs diffs={data.wiki?.maps.find((m) => m.mapId === map.id)?.diffs} hint={t('wiki.listHint')} />
            </article>
          );
        })}
      </div>
    </div>
  );
}
