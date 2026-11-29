import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { routeHref, useHashSubPath } from '../app/useHashRoute.ts';
import { KeyIcon } from '../components/controls.tsx';
import { SeasonalNotes } from '../components/wiki.tsx';
import type { GameData, GameMap, MapPlan, QuestPicture } from '../data/types.ts';
import type { Lookups } from '../data/useGameData.ts';
import { useMapData } from '../data/useMapData.ts';
import { computeTaskStates, isForFaction } from '../domain/quests.ts';
import { useFormat } from '../format.ts';
import { useProfile } from '../state/store.ts';
import { defaultLayers, type LayerId } from './map/layers.ts';
import type { MapLabels, MapSelection, PlacedPin } from './map/LeafletMap.tsx';
import { Detail, LayerList, Lightbox, QuestList } from './map/MapPanels.tsx';
import { bringList, questsOnMap, type QuestOnMap } from './map/quests.ts';

const LeafletMap = lazy(() => import('./map/LeafletMap.tsx'));

/**
 * The maps: the wiki's map picture to zoom and drag, with the wiki's markers and pins for the active
 * quests, the quests' pictures, and what the wiki says about the map. Texts from the wiki are English.
 */
export function MapView({ data, lookups }: { data: GameData; lookups: Lookups }) {
  const { t } = useTranslation();
  const profile = useProfile();
  const chosen = useHashSubPath();
  const mapData = useMapData();
  const extra = mapData.status === 'ready' ? mapData.data : undefined;

  const tasks = useMemo(() => data.tasks.filter((task) => isForFaction(task, profile.faction)), [data.tasks, profile.faction]);
  const states = useMemo(() => computeTaskStates(tasks, profile), [tasks, profile]);
  const active = useMemo(() => tasks.filter((task) => states.get(task.id)?.status === 'available'), [tasks, states]);
  const byMap = useMemo(() => new Map(data.maps.map((m) => [m.id, questsOnMap(active, m.id, extra)])), [data.maps, active, extra]);
  // Quests that may be open: they wait for something the app cannot check, such as a story chapter.
  const maybe = useMemo(() => tasks.filter((task) => states.get(task.id)?.status === 'maybe'), [tasks, states]);
  const maybeByMap = useMemo(() => new Map(data.maps.map((m) => [m.id, questsOnMap(maybe, m.id, extra)])), [data.maps, maybe, extra]);
  const plans = useMemo(() => new Map((extra?.plans ?? []).map((p) => [p.mapId, p])), [extra]);
  const map = data.maps.find((m) => m.id === chosen) ?? data.maps[0];

  return (
    <div className="mpv">
      <header className="vh">
        <h2>{t('map.title')}</h2>
        <p className="lede">{t('map.intro')}</p>
      </header>
      <nav className="mchips" aria-label={t('map.choose')}>
        {data.maps.map((m) => {
          const count = byMap.get(m.id)?.length ?? 0;
          return (
            <a key={m.id} href={routeHref('map', m.id)} className="mchip" aria-current={m.id === map?.id ? 'page' : undefined}>
              {m.name}
              {count > 0 && (
                <span className="n" title={t('map.activeQuests', { count })}>
                  {count}
                </span>
              )}
            </a>
          );
        })}
      </nav>
      {map && (
        <MapPage
          key={map.id}
          map={map}
          quests={byMap.get(map.id) ?? []}
          maybeQuests={maybeByMap.get(map.id) ?? []}
          plan={plans.get(map.id)}
          mapData={mapData}
          lookups={lookups}
          questTotal={data.tasks.filter((task) => task.mapId === map.id || task.objectives.some((o) => o.mapIds.includes(map.id))).length}
        />
      )}
    </div>
  );
}

function MapPage({
  map,
  quests,
  maybeQuests,
  plan,
  mapData,
  lookups,
  questTotal,
}: {
  map: GameMap;
  quests: QuestOnMap[];
  /** Quests that may be open; their pins show while one of them is chosen. */
  maybeQuests: QuestOnMap[];
  plan?: MapPlan;
  mapData: ReturnType<typeof useMapData>;
  lookups: Lookups;
  questTotal: number;
}) {
  const { t } = useTranslation();
  const [layers, setLayers] = useState(defaultLayers);
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const [full, setFull] = useState(false);
  const [picture, setPicture] = useState<QuestPicture | null>(null);
  const chosenMaybe = selection?.type === 'quest' ? maybeQuests.find((q) => q.task.id === selection.taskId) : undefined;
  const pins = useMemo<PlacedPin[]>(
    () =>
      [...quests, ...(chosenMaybe ? [chosenMaybe] : [])].flatMap((q) =>
        q.pins.map((pin) => ({ taskId: q.task.id, name: q.task.name, pin, pictures: q.pictures.length > 0 })),
      ),
    [quests, chosenMaybe],
  );
  const bring = bringList(quests, map.id);
  const toggle = (id: LayerId) =>
    setLayers((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const select = useCallback((next: MapSelection) => setSelection(next), []);
  const closePicture = useCallback(() => setPicture(null), []);
  const labels: MapLabels = {
    zoomIn: t('map.zoomIn'),
    zoomOut: t('map.zoomOut'),
    fit: t('map.fit'),
    fitTitle: t('map.fitTitle'),
    full: t('map.full'),
    exitFull: t('map.exitFull'),
  };

  let canvas;
  if (mapData.status === 'loading') canvas = <p className="mload">{t('map.loadingMap')}</p>;
  else if (mapData.status === 'error')
    canvas = (
      <div className="mload" role="alert">
        <p>{t('map.mapError', { error: mapData.error })}</p>
        <button type="button" className="btn" onClick={mapData.retry}>
          {t('app.retry')}
        </button>
      </div>
    );
  else if (!plan) canvas = <p className="mload">{t('map.noPlan', { map: map.name })}</p>;
  else
    canvas = (
      <Suspense fallback={<p className="mload">{t('map.loadingMap')}</p>}>
        <LeafletMap plan={plan} layers={layers} pins={pins} selection={selection} onSelect={select} full={full} onFull={setFull} labels={labels} />
      </Suspense>
    );

  return (
    <section className="mpg" aria-label={map.name}>
      <p className="raid">
        <b>{t('map.raid', { map: map.name })}</b>{' '}
        {quests.length ? t('map.raidQuests', { count: quests.length }) : t('map.raidNone')}
        {bring.length > 0 && (
          <>
            {' · '}
            {t('map.bring')}{' '}
            <span lang="en">{bring.map(({ item, count }) => (count > 1 ? `${count} × ${item.name}` : item.name)).join(', ')}</span>
          </>
        )}
      </p>
      <div className="mlay">
        <div className={full ? 'mbox full' : 'mbox'}>
          {canvas}
          {selection && (
            <Detail
              selection={selection}
              plan={plan}
              quests={[...quests, ...maybeQuests]}
              pins={pins}
              lookups={lookups}
              onSelect={select}
              onClose={() => setSelection(null)}
              onPicture={setPicture}
            />
          )}
        </div>
        <aside className="mside">
          <QuestList quests={quests} maybeQuests={maybeQuests} mapName={map.name} selection={selection} onSelect={select} lookups={lookups} />
          {plan && <LayerList plan={plan} pins={pins.length} layers={layers} onToggle={toggle} />}
          <p className="mute mnote">{t('map.pinsNote')}</p>
        </aside>
      </div>
      <h3 className="mabout">{t('map.about', { map: map.name })}</h3>
      <MapCard map={map} quests={questTotal} mapName={lookups.mapName} interactive={plan?.wiki} />
      {picture && <Lightbox picture={picture} onClose={closePicture} />}
    </section>
  );
}

function MapCard({
  map,
  quests,
  mapName,
  interactive,
}: {
  map: GameMap;
  quests: number;
  mapName: (id: string | null) => string | undefined;
  interactive?: string;
}) {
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
        {(interactive ?? map.interactive?.url) && (
          <a className="lnk" href={interactive ?? map.interactive?.url} target="_blank" rel="noreferrer">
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
