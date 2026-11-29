import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { wikiThumb } from '../../data/pictures.ts';
import type { MapMarker, MapPlan, QuestPicture } from '../../data/types.ts';
import type { Lookups } from '../../data/useGameData.ts';
import { GLYPHS, LAYERS, PIN_GLYPH, layerOf, type Glyph, type LayerId } from './layers.ts';
import type { MapSelection, PlacedPin } from './LeafletMap.tsx';
import type { QuestOnMap } from './quests.ts';

/** A marker's look outside the map: the glyph in its round badge. */
export function GlyphIcon({ glyph, color, size = 20 }: { glyph: Glyph; color: string; size?: number }) {
  return (
    <svg viewBox="-13 -13 26 26" width={size} height={size} className="gly" style={{ color }} aria-hidden="true">
      <circle className="halo" r="12" />
      <g transform="scale(0.8)" dangerouslySetInnerHTML={{ __html: GLYPHS[glyph] }} />
    </svg>
  );
}

/** The active quests on the map, then those that may be open; choosing one shows its pins and pictures. */
export function QuestList({
  quests,
  maybeQuests = [],
  mapName,
  selection,
  onSelect,
  lookups,
}: {
  quests: QuestOnMap[];
  maybeQuests?: QuestOnMap[];
  mapName: string;
  selection: MapSelection | null;
  onSelect: (selection: MapSelection) => void;
  lookups: Lookups;
}) {
  const { t } = useTranslation();
  const chosen = selection?.type === 'quest' ? selection.taskId : null;
  const list = (items: QuestOnMap[]) => (
    <ul>
      {items.map(({ task, pins, pictures }) => {
        const trader = lookups.traders.get(task.traderId);
        return (
          <li key={task.id}>
            <button
              type="button"
              className={chosen === task.id ? 'mqb on' : 'mqb'}
              aria-pressed={chosen === task.id}
              onClick={() => onSelect({ type: 'quest', taskId: task.id, fly: true })}
            >
              <span className="av" aria-hidden="true">
                {trader?.image ? <img src={trader.image} alt="" loading="lazy" /> : (trader?.name ?? '?').slice(0, 2)}
              </span>
              <span className="mqn">
                <b>{task.name}</b>
                <span className="mute">{t('map.questMeta', { trader: trader?.name ?? task.traderId, level: task.minLevel })}</span>
              </span>
              <span className="mqc">
                {pins.length > 0 && (
                  <span title={t('map.pinCount', { count: pins.length })}>
                    <GlyphIcon glyph="quest" color="var(--c-quest)" size={16} />
                    {pins.length}
                  </span>
                )}
                {pictures.length > 0 && (
                  <span title={t('map.pictureCount', { count: pictures.length })}>
                    <CameraIcon />
                    {pictures.length}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
  return (
    <section className="mql" aria-labelledby="mql-h">
      <h3 id="mql-h">{t('map.activeQuests', { count: quests.length })}</h3>
      {quests.length === 0 ? <p className="mute">{t('map.noActive', { map: mapName })}</p> : list(quests)}
      {maybeQuests.length > 0 && (
        <>
          <h4 className="mqm" title={t('map.maybeTitle')}>
            {t('map.maybeQuests', { count: maybeQuests.length })}
          </h4>
          {list(maybeQuests)}
        </>
      )}
    </section>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" className="i" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** The layers to show, with how many markers each has on this map. */
export function LayerList({
  plan,
  pins,
  layers,
  onToggle,
}: {
  plan: MapPlan;
  pins: number;
  layers: Set<LayerId>;
  onToggle: (id: LayerId) => void;
}) {
  const { t } = useTranslation();
  const counts = new Map<LayerId, number>([['quests', pins]]);
  for (const marker of plan.markers) {
    const id = layerOf(marker.kind).id;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return (
    <section className="mly" aria-labelledby="mly-h">
      <h3 id="mly-h">{t('map.layers')}</h3>
      <ul>
        {LAYERS.filter((layer) => layer.id === 'quests' || counts.get(layer.id)).map((layer) => (
          <li key={layer.id}>
            <label className={layers.has(layer.id) ? 'ly' : 'ly off'}>
              <input type="checkbox" checked={layers.has(layer.id)} onChange={() => onToggle(layer.id)} />
              <GlyphIcon glyph={layer.glyph} color={layer.color} />
              <span>{t(`map.layer.${layer.id}`)}</span>
              <span className="n">{counts.get(layer.id) ?? 0}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface DetailProps {
  selection: MapSelection;
  plan?: MapPlan;
  quests: QuestOnMap[];
  pins: PlacedPin[];
  lookups: Lookups;
  onSelect: (selection: MapSelection) => void;
  onClose: () => void;
  onPicture: (picture: QuestPicture) => void;
}

/** What is chosen: a quest with its objectives, places and pictures, or a marker of the wiki. */
export function Detail({ selection, plan, quests, pins, lookups, onSelect, onClose, onPicture }: DetailProps) {
  const { t } = useTranslation();
  const close = (
    <button type="button" className="x" aria-label={t('map.close')} onClick={onClose}>
      ×
    </button>
  );

  if (selection.type === 'marker') {
    const marker: MapMarker | undefined = plan?.markers[selection.index];
    if (!marker) return null;
    const layer = layerOf(marker.kind);
    return (
      <div className="mdet" role="region" aria-label={marker.title}>
        <header>
          <span className="mute">{t(`map.layer.${layer.id}`)}</span>
          {close}
        </header>
        <h3 lang="en">{marker.title}</h3>
        {marker.text && (
          <p className="mtxt" lang="en">
            {marker.text}
          </p>
        )}
        {marker.image && (
          <button type="button" className="mpicb" onClick={() => onPicture({ url: marker.image as string, caption: marker.title })}>
            <img src={wikiThumb(marker.image, 480)} alt={marker.title} loading="lazy" />
          </button>
        )}
      </div>
    );
  }

  const quest = quests.find((q) => q.task.id === selection.taskId);
  if (!quest) return null;
  const { task, pictures } = quest;
  const trader = lookups.traderName(task.traderId);
  const own = pins.map((p, index) => ({ ...p, index })).filter((p) => p.taskId === task.id);
  const keys = task.keys.flatMap((g) => g.keys);
  const fly = (index: number) => onSelect({ type: 'quest', taskId: task.id, pin: index, fly: true });

  return (
    <div className="mdet" role="region" aria-label={task.name}>
      <header>
        <span className="mute">{t('map.questHeader', { trader, level: task.minLevel })}</span>
        {close}
      </header>
      <h3>{task.name}</h3>
      {task.objectives.length > 0 && (
        <ul className="qo" lang="en">
          {task.objectives.map((o, i) => {
            const at = own.filter((p) => p.pin.objective === i);
            return (
              <li key={o.id}>
                {o.description}
                {o.optional && <span className="opt"> ({t('quests.optional')})</span>}
                {at.map((p) => (
                  <button key={p.index} type="button" className="mpin" title={t('map.showPin', { place: p.pin.title })} onClick={() => fly(p.index)}>
                    <GlyphIcon glyph={PIN_GLYPH[p.pin.reason]} color="var(--c-quest)" size={18} />
                    <span className="sr">{t('map.showPin', { place: p.pin.title })}</span>
                  </button>
                ))}
              </li>
            );
          })}
        </ul>
      )}
      {keys.length > 0 && (
        <p className="mbring">
          <GlyphIcon glyph="key" color="var(--c-key)" size={18} />
          <span>
            {t('map.bringKeys')}{' '}
            <span lang="en">{keys.map((k) => k.name).join(', ')}</span>
          </span>
        </p>
      )}
      {own.length > 0 ? (
        <div className="mpl">
          <h4>{t('map.onMap')}</h4>
          <ul>
            {own.map((p) => (
              <li key={p.index}>
                <button
                  type="button"
                  className={selection.pin === p.index ? 'on' : undefined}
                  aria-pressed={selection.pin === p.index}
                  onClick={() => fly(p.index)}
                >
                  <GlyphIcon glyph={PIN_GLYPH[p.pin.reason]} color="var(--c-quest)" size={18} />
                  <span lang="en">{p.pin.title}</span>
                </button>
                <span className="mute">{t(`map.reason.${p.pin.reason}`)}</span>
                {p.pin.image && (
                  <button
                    type="button"
                    className="mpicx"
                    title={t('map.showPicture')}
                    aria-label={`${t('map.showPicture')}: ${p.pin.title}`}
                    onClick={() => onPicture({ url: p.pin.image as string, caption: p.pin.title })}
                  >
                    <CameraIcon />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mute">{pictures.length ? t('map.noPinsPictures') : t('map.noPins')}</p>
      )}
      {pictures.length > 0 && (
        <div className="mpics">
          <h4>{t('map.pictures', { count: pictures.length })}</h4>
          <ul>
            {pictures.map((p) => (
              <li key={p.url}>
                <button type="button" onClick={() => onPicture(p)} title={t('map.enlarge')}>
                  <img src={wikiThumb(p.url, 360)} alt={p.caption ?? ''} loading="lazy" />
                </button>
                {(p.caption || p.section) && (
                  <span lang="en">{[p.section, p.caption].filter(Boolean).join(': ')}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {task.wiki && (
        <p className="mlinks">
          <a className="lnk" href={task.wiki} target="_blank" rel="noreferrer">
            {t('map.questWiki')}
          </a>
        </p>
      )}
    </div>
  );
}

/** A picture large, over everything; Escape or a click outside closes it. */
export function Lightbox({ picture, onClose }: { picture: QuestPicture; onClose: () => void }) {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const key = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="lbx" role="dialog" aria-modal="true" aria-label={picture.caption ?? t('map.picture')} onClick={onClose}>
      <figure onClick={(event) => event.stopPropagation()}>
        <img src={wikiThumb(picture.url, 1600)} alt={picture.caption ?? ''} />
        <figcaption>
          {picture.caption && <span lang="en">{picture.caption}</span>}
          <a className="lnk" href={picture.url} target="_blank" rel="noreferrer">
            {t('map.openOriginal')}
          </a>
        </figcaption>
      </figure>
      <button ref={button} type="button" className="x" aria-label={t('map.close')} onClick={onClose}>
        ×
      </button>
    </div>
  );
}
