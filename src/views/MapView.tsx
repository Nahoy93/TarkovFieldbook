import { useTranslation } from 'react-i18next';
import { KeyIcon } from '../components/controls.tsx';
import { SeasonalNotes } from '../components/wiki.tsx';
import type { GameData, GameMap } from '../data/types.ts';
import { useFormat } from '../format.ts';

/**
 * The maps as the wiki describes them: extracts, transits, bosses, keys and pictures, with the wiki's
 * interactive map a link away. Texts from the wiki are English.
 */
export function MapView({ data }: { data: GameData }) {
  const { t } = useTranslation();
  const mapName = (id: string | null) => data.maps.find((m) => m.id === id)?.name;
  const questCount = (map: GameMap) =>
    data.tasks.filter((task) => task.mapId === map.id || task.objectives.some((o) => o.mapIds.includes(map.id))).length;

  return (
    <div className="mpv">
      <header className="vh">
        <h2>{t('map.title')}</h2>
        <p className="lede">{t('map.intro')}</p>
      </header>
      <div className="mcards">
        {data.maps.map((map) => (
          <MapCard key={map.id} map={map} quests={questCount(map)} mapName={mapName} />
        ))}
      </div>
    </div>
  );
}

function MapCard({ map, quests, mapName }: { map: GameMap; quests: number; mapName: (id: string | null) => string | undefined }) {
  const { t } = useTranslation();
  const format = useFormat();
  const [picture, ...pictures] = map.pictures;
  const extracts = (faction: string) => map.extracts.filter((e) => e.faction === faction).length;
  const questKeys = map.keys.filter((k) => k.quest).length;
  // "10-12" fits the header; the wiki's longer wordings ("Level <21: 9-10 …") get a row of their own.
  const simplePlayers = !!map.players && /^\d+\s*[-–]\s*\d+$/.test(map.players);
  const id = `map-${map.id}`;

  return (
    <article className="mc" aria-labelledby={id}>
      {picture && (
        <a className="mpic" href={picture.url} target="_blank" rel="noreferrer" title={t('map.openPicture')}>
          <img src={picture.thumb} alt={t('map.pictureAlt', { title: picture.title, map: map.name })} loading="lazy" />
        </a>
      )}
      <header>
        <h3 id={id}>{map.name}</h3>
        <span className="mute">
          {[simplePlayers && t('map.players', { players: map.players }), map.raidDuration && t('map.duration', { minutes: map.raidDuration })]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </header>
      {map.description && (
        <p className="mdesc" lang="en">
          {map.description}
        </p>
      )}
      <dl>
        {map.players && !simplePlayers && (
          <div>
            <dt>{t('map.playersLabel')}</dt>
            <dd lang="en">{map.players}</dd>
          </div>
        )}
        <div>
          <dt>{t('map.extracts')}</dt>
          {/* A no-break space keeps each count on the line of its label. */}
          <dd>{`${t('map.pmc')} ${extracts('pmc')} · ${t('map.scav')} ${extracts('scav')} · ${t('map.shared')} ${extracts('shared')}`}</dd>
        </div>
        <div>
          <dt>{t('map.transits')}</dt>
          <dd>{map.transits.map((tr) => mapName(tr.toMapId) ?? tr.name.replace(/^transit to\s+/i, '')).join(', ') || t('map.none')}</dd>
        </div>
        <div>
          <dt>{t('map.bosses')}</dt>
          <dd lang="en">
            {map.bosses
              .map((b) => (b.chance === undefined ? b.name : t('map.chance', { name: b.name, chance: format.percent(b.chance) })))
              .join(', ') || t('map.none')}
          </dd>
        </div>
        <div>
          <dt>{t('map.keys')}</dt>
          <dd>{map.keys.length ? t('map.keyCount', { count: map.keys.length, quests: questKeys }) : t('map.none')}</dd>
        </div>
        {map.interactive && (
          <div>
            <dt>{t('map.marked')}</dt>
            <dd>{t('map.markedCounts', { locked: map.interactive.locked, caches: map.interactive.caches })}</dd>
          </div>
        )}
      </dl>

      {map.extracts.length + map.transits.length > 0 && (
        <details className="mlist">
          <summary>{t('map.exitList', { count: map.extracts.length + map.transits.length })}</summary>
          <ul className="mxl">
            {[...map.extracts, ...map.transits.map((tr) => ({ ...tr, faction: 'transit' as const }))].map((exit) => (
              <li key={`${exit.faction}-${exit.name}`}>
                <span className={`mfx ${exit.faction}`}>{t(`map.${exit.faction}`)}</span>
                <span className="mxn" lang="en">
                  {exit.image ? (
                    <a href={exit.image} target="_blank" rel="noreferrer" title={t('map.openPicture')}>
                      {exit.name}
                    </a>
                  ) : (
                    exit.name
                  )}
                </span>
                {(exit.singleUse || exit.always === false) && (
                  <span className="mxf">
                    {[exit.always === false && t('map.notAlways'), exit.singleUse && t('map.singleUse')].filter(Boolean).join(' · ')}
                  </span>
                )}
                {exit.requirement && (
                  <span className="mxr" lang="en">
                    {exit.requirement}
                  </span>
                )}
                {exit.note && (
                  <span className="mxr mute" lang="en">
                    {exit.note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {map.keys.length > 0 && (
        <details className="mlist">
          <summary>{t('map.keyList', { count: map.keys.length })}</summary>
          <ul className="mkl">
            {map.keys.map((key) => (
              <li key={key.id}>
                <span className="ico" aria-hidden="true">
                  {key.icon ? <img src={key.icon} alt="" loading="lazy" /> : <KeyIcon />}
                </span>
                <span lang="en">{key.name}</span>
                {key.quest && <span className="tg">{t('map.questKey')}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      <SeasonalNotes notes={map.notes} />
      <p className="mlinks">
        <span className="mute">{t('map.quests', { count: quests })}</span>
        {map.interactive && (
          <a className="lnk" href={map.interactive.url} target="_blank" rel="noreferrer">
            {t('map.interactive')}
          </a>
        )}
        {pictures.map((p) => (
          <a key={p.url} className="lnk" href={p.url} target="_blank" rel="noreferrer" lang="en">
            {p.title}
          </a>
        ))}
        {map.wiki && (
          <a className="lnk" href={map.wiki} target="_blank" rel="noreferrer">
            {t('map.wikiPage')}
          </a>
        )}
      </p>
    </article>
  );
}
