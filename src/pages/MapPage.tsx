/**
 * The map: the whole screen is the map. A floating panel lists the open quests here with their
 * objectives to tick and their places, what to bring, the items to collect (tickable while the map
 * is open, with where they are found) and what the wiki says about the map. Layers come in presets,
 * one of them the containers and caches that may hold what the player needs; raid mode keeps the
 * screen awake, and ending it (or opening another map in it) takes the player's position off the map.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useM } from '../App.tsx';
import { setTaskMark } from '../app/actions.ts';
import { Ico, objectiveIcon } from '../app/icons.tsx';
import { canFollow } from '../app/logsFolder.ts';
import { objectiveOn, type MapInfo } from '../app/model.ts';
import { go, href, parseRoute, replace } from '../app/route.ts';
import { clearShot, followShots, stopShots, useShots } from '../app/shots.ts';
import { Av, Chk, Fir, ItemIcon, Seg, Step, Tabs, toast, useMedia, useUI, WIDE } from '../app/ui.tsx';
import { tabPanel } from '../app/tabs.ts';
import { wikiThumb } from '../data/pictures.ts';
import type { GameMap, MapPlan, QuestPin } from '../data/types.ts';
import { isCurrency, type ItemNeed } from '../domain/items.ts';
import { useRaidMapId } from '../desktop/game.ts';
import { useDesktopPrefs } from '../desktop/prefs.ts';
import { useFormat } from '../format.ts';
import { boxType, defaultLayers, glyphSvg, LAYERS, type LayerId } from '../map/layers.ts';
import { lootAt, lootByPlace, markerPlaces, placeKey } from '../map/loot.ts';
import { placeShot } from '../map/position.ts';
import { bringList, pinChoices, pinDone, pinObjectives } from '../map/quests.ts';
import { useStore } from '../state/store.ts';
import { syncServer } from '../sync/api.ts';
import { anyFriendPlaced, friendColor, friendsDone, friendsHere, friendsOnMap, nameList, POSITIONS_EVERY, useFriendQuests, type TheirQuest } from '../sync/friends.ts';
import { mapShown } from '../sync/position.ts';
import { useSpot, useSpotReading } from '../sync/spot.ts';
import { useSync } from '../sync/state.ts';
import { FriendDots } from '../app/FriendDots.tsx';
import type { MapControls, Mate, Me, Placed, Sel } from './LMap.tsx';

const LMap = lazy(() => import('./LMap.tsx'));

const PRESETS: { id: 'raid' | 'loot' | 'all'; layers: LayerId[] }[] = [
  { id: 'raid', layers: ['quests', 'friends', 'pmc', 'shared', 'transit', 'boss'] },
  { id: 'loot', layers: ['quests', 'loot', 'caches', 'keys', 'locked', 'containers'] },
  { id: 'all', layers: LAYERS.map((l) => l.id) },
];

type Tab = 'quests' | 'bring' | 'items' | 'about';

export default function MapPage({ mapId }: { mapId?: string }) {
  const m = useM();
  const info = m.maps.find((x) => x.map.id === mapId);
  // The Windows app knows the map of the raid the game is in: the map page opens there (if the player wants).
  const raidMapId = useRaidMapId((id) => m.map.has(id));
  const followRaid = useDesktopPrefs((p) => p.followRaid);
  const best =
    (followRaid && raidMapId ? m.maps.find((x) => x.map.id === raidMapId) : undefined) ??
    m.maps.find((x) => x.quests.length && x.plan) ??
    m.maps.find((x) => x.plan) ??
    m.maps[0];
  useEffect(() => {
    if (!info && best) replace('map', best.map.id);
  }, [info, best]);
  if (!info) return null;
  return <MapView key={info.map.id} info={info} />;
}

function MapView({ info }: { info: MapInfo }) {
  const { t, i18n } = useTranslation();
  const format = useFormat();
  const m = useM();
  const p = m.profile;
  const quality = useStore((s) => s.settings.quality);
  const setQuality = useStore((s) => s.setQuality);
  const toggleObjective = useStore((s) => s.toggleObjective);
  const setCollected = useStore((s) => s.setCollected);
  const ui = useUI();
  const mapId = info.map.id;
  const plan = info.plan;
  // The wiki's own picture of the map, for a map it has no interactive map of yet.
  const picture = plan ? undefined : info.map.pictures[0];
  const wide = useMedia(WIDE);
  const [tab, setTab] = useState<Tab>(plan ? 'quests' : 'about');
  const [layers, setLayers] = useState<Set<LayerId>>(() => (ui.raid ? new Set(PRESETS[0].layers) : defaultLayers()));
  // The container types to show; none chosen shows them all. Kept when another map opens.
  const [boxes, setBoxes] = useState<Set<string>>(() => new Set());
  const [sel, setSel] = useState<Sel | null>(null);
  // With quests started here, the map shows those first; the rest are one tap away.
  const startedHere = useMemo(() => info.quests.filter((q) => m.started.has(q.task.id)), [info, m.started]);
  const [which, setWhich] = useState<'started' | 'all' | 'friends'>(() =>
    startedHere.length && !(ui.focus && !startedHere.some((q) => q.task.id === ui.focus)) ? 'started' : 'all',
  );
  // Friends who share their progress: the quests they have here too, and theirs that the player has not.
  const friends = useFriendQuests(m);
  const around = useMemo(() => friendsOnMap(friends, info.quests, mapId, m.task, m.b.maps), [friends, info.quests, mapId, m.task, m.b.maps]);
  const withFriends = useMemo(() => info.quests.filter((q) => around.shared.has(q.task.id)), [info.quests, around]);
  const shown =
    which === 'started' && startedHere.length ? startedHere
    : which === 'friends' && withFriends.length ? withFriends
    : info.quests;
  const bring = useMemo(() => (shown === info.quests ? info.bring : bringList(shown, info.map.id)), [shown, info]);
  // A quest opened from its details is shown on arrival.
  const [focus, setFocus] = useState<string | null>(() => {
    const id = ui.focus;
    return id && info.quests.some((x) => x.task.id === id) ? id : null;
  });
  const [picker, setPicker] = useState(false);
  const [layerPanel, setLayerPanel] = useState(false);
  const [raid, setRaid] = useState(ui.raid);
  const [full, setFull] = useState(false);
  const [fly, setFly] = useState<{ key: number; points: { x: number; y: number }[] } | null>(null);
  const [collapsed, setCollapsed] = useState(() => !wide && !ui.focus);
  const wrap = useRef<HTMLDivElement>(null);
  const controls = useRef<MapControls | null>(null);
  // The list's quest rows, by quest, and the one to bring into view.
  const rows = useRef(new Map<string, HTMLElement>());
  const [reveal, setReveal] = useState<{ id: string } | null>(null);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);

  const pins: Placed[] = useMemo(
    () =>
      shown.flatMap((q) =>
        q.pins.map((pin, index) => ({
          taskId: q.task.id,
          name: q.task.name,
          pin,
          index,
          done: pinDone(q.task, pin, p.objectives),
          dots: around.shared.get(q.task.id)?.map((f) => friendColor(f.color)),
        })),
      ),
    [shown, p.objectives, around],
  );
  const friendPins: Placed[] = useMemo(
    () =>
      around.theirs.flatMap((q) =>
        q.pins.map((pin, index) => ({
          taskId: q.task.id,
          name: q.task.name,
          pin,
          index,
          done: friendsDone(q, index),
          who: q.friends.map((f) => f.name).join(', '),
          color: friendColor(q.friends[0].color),
          dots: q.friends.slice(1).map((f) => friendColor(f.color)),
        })),
      ),
    [around],
  );
  const allPins = useMemo(() => [...pins, ...friendPins], [pins, friendPins]);

  // Where the player is, from their newest screenshot in the game (a computer with Chrome or Edge).
  const shots = useShots();
  // A raid whose map the app knows (the Windows app): the player is on that map and no other.
  const raidMapId = useRaidMapId((id) => m.map.has(id));
  const elsewhere = !!raidMapId && raidMapId !== mapId;
  // Where another of the player's devices places them (the computer that plays), while this one
  // does not: so a phone shows the map beside the screen.
  const devices = useSync((s) => !!s.me && s.ownDevices && s.status !== 'gone') && !!syncServer();
  useSpotReading(devices && !shots.on);
  const spot = useSpot((s) => s.pos);
  const far = devices && !shots.on ? spot : null;
  const me: Me | null = useMemo(() => {
    const placed = plan && shots.shot && !elsewhere ? placeShot(plan, shots.shot) : null;
    if (placed && shots.shot) return { ...placed, key: shots.shot.name, label: t('map.you') };
    const there = plan && far?.mapId === mapId ? placeShot(plan, far) : null;
    return there && far ? { ...there, key: `far:${far.at}:${far.x}:${far.z}`, label: t('map.you') } : null;
  }, [plan, shots.shot, elsewhere, far, mapId, t]);
  const canShow = !!plan?.position && canFollow();
  // The map shown places the player's new screenshots for friends, also after the page is left.
  useEffect(() => mapShown(mapId, plan), [mapId, plan]);
  const position = useSync((s) => s.position);
  const sharing = useSync((s) => s.sharePosition && s.shares.length > 0) && !!syncServer();
  const shared = !!me && sharing && position?.mapId === mapId && position.at === shots.shot?.at.toISOString();

  // Friends who show where they are, on this map; their labels say how old the screenshot is.
  const syncFriends = useSync((s) => s.friends);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const mates: Mate[] = useMemo(
    () =>
      friendsHere(syncFriends, m.b.mode, mapId, plan, now).map((f) => {
        const min = Math.max(0, Math.floor((now - Date.parse(f.at)) / 60_000));
        const name = f.name || t('sync.friendNoName');
        return { key: `${f.id}:${f.at}`, x: f.x, y: f.y, heading: f.heading, color: friendColor(f.color), label: min < 1 ? t('map.mateNow', { name }) : t('map.mateAgo', { name, min }) };
      }),
    [syncFriends, m.b.mode, mapId, plan, now, t],
  );
  // While the player follows their screenshots or a friend shows where they are, friends are read
  // more often, so their dots keep up.
  const following = shots.on;
  const friendPlaced = useMemo(() => anyFriendPlaced(syncFriends, now), [syncFriends, now]);
  const hasFriends = syncFriends.length > 0;
  useEffect(() => {
    if (!syncServer() || !hasFriends || !(following || friendPlaced)) return;
    const read = () => {
      if (document.visibilityState === 'hidden') return;
      void import('../sync/engine.ts').then((engine) => engine.refreshFriends(false, POSITIONS_EVERY), () => undefined);
    };
    read();
    const timer = setInterval(read, POSITIONS_EVERY);
    return () => clearInterval(timer);
  }, [hasFriends, following, friendPlaced]);
  const showMe = async (pick = false) => {
    try {
      await followShots(pick);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast({ title: t('map.meError'), icon: 'alert' });
    }
  };
  const meStatus = (() => {
    if (!plan?.position) return t('map.meNoMap', { map: info.map.name });
    if (!shots.shot) return shots.found ? t('map.meWait') : t('map.meEmpty', { folder: shots.folder });
    const time = format.when(shots.shot.at.toISOString());
    if (!me) return t('map.meElsewhere', { time, map: info.map.name });
    return shared ? `${t('map.meAt', { time })} · ${t('map.meShared')}` : t('map.meAt', { time });
  })();

  const flyTo = (points: { x: number; y: number }[]) => {
    if (points.length) setFly({ key: Date.now(), points });
  };

  // A quest's marker chosen on the map also opens that quest in the list beside it, where the list
  // shows (not folded away). The map stays where it is. A click on the map's free ground closes the
  // open quest with the card, so every marker shows again.
  const selectOnMap = (next: Sel | null) => {
    setSel(next);
    if (!next) setFocus(null);
    if (next?.type !== 'pin' || collapsed) return;
    setFocus(next.taskId);
    setTab('quests');
    setReveal({ id: next.taskId });
  };
  // The quest opened from its marker comes to the top of the list when it is out of view, or when
  // it runs out of view below and is not near the top already.
  useEffect(() => {
    const row = reveal && rows.current.get(reveal.id);
    const box = row?.closest('.mscroll');
    if (!row || !box) return;
    const r = row.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (r.top < b.top || (r.bottom > b.bottom && r.top > b.top + 48)) box.scrollTo?.({ top: box.scrollTop + r.top - b.top - 8, behavior: 'smooth' });
  }, [reveal]);
  const rowRef = (id: string) => (el: HTMLDivElement | null) => {
    if (el) rows.current.set(id, el);
    else rows.current.delete(id);
  };

  // The quest and raid mode asked for on arrival are taken; the map flies to that quest once it is drawn.
  useEffect(() => {
    useUI.getState().set({ focus: null, raid: false });
    const q = focus ? info.quests.find((x) => x.task.id === focus) : undefined;
    if (!q) return;
    const timer = setTimeout(() => flyTo(q.pins), 250);
    return () => clearTimeout(timer);
    // Once, when the map opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The chat may keep its Morse code quiet in raid mode, as the player chooses.
  useEffect(() => {
    useUI.getState().set({ raiding: raid });
    return () => useUI.getState().set({ raiding: false });
  }, [raid]);

  // Raid mode keeps the screen awake where the browser allows it.
  useEffect(() => {
    if (!raid) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then(
      (l) => (lock.current = l),
      () => undefined,
    );
    return () => {
      lock.current?.release().catch(() => undefined);
      lock.current = null;
    };
  }, [raid]);

  // Another map opened from raid mode (the picker, the search, Back) ends it, and with it the raid: the
  // position does not go along. Another page, such as the quests in the middle of a raid, keeps it.
  useEffect(() => {
    if (!raid) return;
    return () => {
      const next = parseRoute(window.location.hash);
      if (next.page === 'map' && next.arg && next.arg !== mapId) clearShot();
    };
  }, [raid, mapId]);

  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else if (wrap.current?.requestFullscreen) wrap.current.requestFullscreen().catch(() => toast({ title: t('map.noFullscreen'), icon: 'info' }));
    else toast({ title: t('map.noFullscreen'), icon: 'info' });
  };

  const startRaid = () => {
    setRaid(true);
    setLayers(new Set(PRESETS[0].layers));
    setTab('quests');
  };
  // The raid is over: the player's position leaves the map, and friends no longer see it, until the
  // next screenshot (so it does not stay on the next map).
  const endRaid = () => {
    setRaid(false);
    clearShot();
  };

  // How a pin's place was found. On a map made by hand the places come from the guide's words, set
  // by hand, not from a mark in a guide picture.
  const reasonText = (reason: QuestPin['reason']) => t(`map.reason.${plan?.hand && reason === 'marked' ? 'hand' : reason}`);

  const items = m.needsNext.filter((n) => !isCurrency(n.item));
  const missingItems = items.filter((n) => (p.items[n.key] ?? 0) < n.count);
  // The containers and caches here that may hold an item still missing, by the item pages (items.json).
  const found = m.b.itemInfo.found;
  const loot = lootByPlace(missingItems, found);
  const lootTypes = plan ? [...new Set(plan.markers.filter((mk) => mk.kind === 'container').map(boxType))].filter((type) => loot.has(placeKey(type))) : [];
  const lootCaches = !!plan?.markers.some((mk) => mk.kind === 'cache' && markerPlaces(mk).some((key) => loot.has(key)));
  const showNeeded = () => {
    setLayers(new Set<LayerId>(['quests', 'loot', ...(lootCaches ? (['caches'] as const) : []), ...(lootTypes.length ? (['containers'] as const) : [])]));
    setBoxes(new Set(lootTypes));
  };
  const lootLeft = (n: ItemNeed) => n.count - (p.items[n.key] ?? 0);
  /** The containers and caches on this map where one item may be found, and their types: shown alone, from the items tab. */
  const placesHere = (n: ItemNeed) => {
    const keys = new Set((found[n.item.id] ?? []).map(placeKey));
    const markers = plan ? plan.markers.filter((mk) => markerPlaces(mk).some((key) => keys.has(key))) : [];
    const types = [...new Set(markers.filter((mk) => mk.kind === 'container').map(boxType))];
    const caches = markers.some((mk) => mk.kind === 'cache');
    return { markers, types, caches };
  };
  const showPlaces = (n: ItemNeed) => {
    const { markers, types, caches } = placesHere(n);
    const next = new Set(layers);
    if (types.length) next.add('containers');
    else next.delete('containers');
    if (caches) next.add('caches');
    setLayers(next);
    setBoxes(new Set(types));
    flyTo(markers);
    toast({ title: t('map.lootShown', { item: n.item.name }), sub: [...types, ...(caches ? [t('map.layer.caches')] : [])].join(' · '), icon: 'items' });
  };
  // On a wide screen the tools stand over the map's right edge; on a phone the map needs the whole width.
  const room: [number, number, number] = wide ? [collapsed ? 0 : 400, 0, 64] : [0, collapsed ? 70 : Math.round(innerHeight * 0.46), 0];
  // The position's chip sits in the middle of the map beside the panel, not under it.
  const chipAt = wide ? { left: `calc(50% + ${(room[0] - room[2]) / 2}px)`, maxWidth: `calc(100% - ${room[0] + room[2] + 32}px)` } : undefined;

  const selection = (() => {
    if (!sel || !plan) return null;
    if (sel.type === 'area') {
      const area = plan.cultists?.areas[sel.index];
      if (!area || !plan.cultists) return null;
      return {
        kicker: t('map.layer.cultists'),
        title: area.title,
        text: `${plan.cultists.text} ${plan.cultists.when}`,
        image: plan.cultists.picture,
        taskId: undefined,
        objective: undefined,
        which: undefined,
        choices: [],
        shared: false,
        loot: [] as ItemNeed[],
      };
    }
    if (sel.type === 'marker') {
      const mk = plan.markers[sel.index];
      if (!mk) return null;
      const layer = LAYERS.find((l) => l.kinds.includes(mk.kind));
      return {
        kicker: layer ? t(`map.layer.${layer.id}`) : t('map.marker'),
        title: mk.title,
        text: mk.text,
        image: mk.image,
        taskId: undefined,
        objective: undefined,
        which: undefined,
        choices: [],
        shared: false,
        loot: lootAt(mk, loot),
      };
    }
    const q = info.quests.find((x) => x.task.id === sel.taskId);
    const theirs: TheirQuest | undefined = q ? undefined : around.theirs.find((x) => x.task.id === sel.taskId);
    const quest = q ?? theirs;
    const pin = quest?.pins[sel.index];
    if (!quest || !pin) return null;
    const o = pin.objective !== undefined ? quest.task.objectives[pin.objective] : undefined;
    // A guide's place that may be for several objectives offers them all (to tick: the player's own quests).
    const choices = o || theirs ? [] : pinChoices(quest.task, pin).map((i) => quest.task.objectives[i]);
    return {
      kicker: theirs ? `${nameList(i18n.language, theirs.friends.map((f) => f.name))} · ${quest.task.name}` : quest.task.name,
      title: pin.title,
      text: pin.text ?? o?.description,
      image: pin.image,
      taskId: quest.task.id,
      // A friends' quest is theirs to tick.
      objective: theirs ? undefined : o,
      which: o ? { n: pin.objective! + 1, count: quest.task.objectives.length } : undefined,
      choices,
      // Approved by hand for several objectives: the place is for them all, not one of them.
      shared: !!pin.objectives,
      reason: pin.reason,
      loot: [] as ItemNeed[],
    };
  })();

  return (
    <div className={`mapwrap${raid ? ' raid' : ''}`} ref={wrap}>
      {plan ? (
        <Suspense fallback={<p className="mload">{t('map.loadingMap')}</p>}>
          <LMap
            plan={plan}
            quality={quality}
            layers={layers}
            boxes={boxes}
            pins={allPins}
            sel={sel}
            focus={focus}
            onSelect={selectOnMap}
            fly={fly}
            room={room}
            compact={!wide}
            me={me}
            mates={mates}
            controlsRef={controls}
          />
        </Suspense>
      ) : picture && !m.b.mapsError ? (
        // A map the wiki has no interactive map of yet: its own picture of the map, which has no markers.
        <figure className="noplan wikipic" style={{ paddingLeft: room[0] ? room[0] + 20 : undefined, paddingBottom: room[1] ? room[1] + 24 : undefined }}>
          <button type="button" onClick={() => ui.set({ lightbox: { src: picture.url, caption: picture.title } })}>
            <img src={wikiThumb(picture.url, 1600)} alt={t('map.pictureAlt', { title: picture.title, map: info.map.name })} />
          </button>
          <figcaption>{t('map.noPlanPicture', { map: info.map.name, title: picture.title })}</figcaption>
        </figure>
      ) : (
        <div className="noplan" style={{ paddingLeft: wide && !collapsed ? 420 : undefined }}>
          <Ico n="map" className="lg" />
          <p>{m.b.mapsError ? t('map.mapError', { error: m.b.mapsError }) : t('map.noPlan', { map: info.map.name })}</p>
        </div>
      )}

      {shots.on && plan && (
        <div className="ovl float mechip" role="status" style={chipAt}>
          <span className={`medot${me ? '' : ' off'}`} />
          <span className="grow">{meStatus}</span>
          {!shots.found && (
            <button type="button" className="btn sm" onClick={() => void showMe(true)}>
              {t('map.meFolder')}
            </button>
          )}
          <button type="button" className="btn ghost ic sm" onClick={stopShots} aria-label={t('map.meStop')} title={t('map.meStop')}>
            <Ico n="close" className="sm" />
          </button>
        </div>
      )}
      {/* The player's other device places them: here, or on another map that is one tap away. */}
      {far && !(shots.resume && canShow) && (far.mapId === mapId ? !!me : m.map.has(far.mapId)) && (
        <div className="ovl float mechip" role="status" style={chipAt}>
          <span className={`medot${me ? '' : ' off'}`} />
          <span className="grow">
            {far.mapId === mapId ? t('map.meFar', { time: format.when(far.at) }) : t('map.meFarElsewhere', { map: m.map.get(far.mapId)?.name ?? far.mapId })}
          </span>
          {far.mapId !== mapId && (
            <a className="btn sm" href={href('map', far.mapId)}>
              {t('map.meFarOpen')}
            </a>
          )}
        </div>
      )}
      {/* Followed before the page reloaded, and the browser wants a click to read the folder again. */}
      {!shots.on && shots.resume && canShow && (
        <div className="ovl float mechip" role="status" style={chipAt}>
          <span className="medot off" />
          <span className="grow">{t('map.meResume', { folder: shots.resume })}</span>
          <button type="button" className="btn sm" onClick={() => void showMe()}>
            {t('map.meResumeGo')}
          </button>
          <button type="button" className="btn ghost ic sm" onClick={stopShots} aria-label={t('map.meStop')} title={t('map.meStop')}>
            <Ico n="close" className="sm" />
          </button>
        </div>
      )}

      {raid && (
        <div className="ovl float raidbar" role="status">
          <span className="dotlive" />
          <b>{t('map.raidMode')}</b>
          <span className="mut onlyd">{t('map.raidStatus', { map: info.map.name, count: info.open })}</span>
          <button type="button" className="btn sm" onClick={endRaid}>
            {t('map.raidEnd')}
          </button>
        </div>
      )}

      <section className={`ovl float mside${collapsed ? ' closed min' : ''}`} aria-label={t('map.panel', { map: info.map.name })}>
        <header>
          <button type="button" className="mswitch" onClick={() => setPicker(!picker)} aria-expanded={picker} aria-label={`${t('map.choose')}: ${info.map.name}`}>
            <Ico n="map" />
            <b>{info.map.name}</b>
            <Ico n="down" className="sm" />
          </button>
          <button type="button" className="btn ghost ic" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? t('map.showPanel') : t('map.hidePanel')}>
            <Ico n={collapsed ? (wide ? 'down' : 'up') : wide ? 'up' : 'down'} />
          </button>
        </header>
        {!collapsed && (
          <>
            <Tabs
              id="mside"
              className="tabs"
              label={t('map.panelTabs')}
              value={tab}
              onChange={setTab}
              options={[
                { id: 'quests', label: <>{t('nav.quests')} <span className="n">{shown.length}</span></> },
                { id: 'bring', label: <>{t('map.bringTab')} <span className="n">{bring.length}</span></> },
                { id: 'items', label: <>{t('nav.items')} <span className="n">{missingItems.length}</span></> },
                { id: 'about', label: t('map.aboutTab') },
              ]}
            />
            <div className="mscroll" {...tabPanel('mside', tab)}>
              {tab === 'quests' && (
                <>
                  {(startedHere.length > 0 || withFriends.length > 0) && (
                    <Seg
                      label={t('map.which')}
                      value={which}
                      onChange={setWhich}
                      options={[
                        ...(startedHere.length ? [{ id: 'started' as const, label: t('status.started'), n: startedHere.length }] : []),
                        { id: 'all' as const, label: t('map.allActive'), n: info.quests.length },
                        ...(withFriends.length ? [{ id: 'friends' as const, label: t('map.withFriends'), n: withFriends.length }] : []),
                      ]}
                    />
                  )}
                  {!info.quests.length && (
                    <div className="empty">
                      <h3>{t('map.noQuests')}</h3>
                      <p>{t('map.noQuestsHint')}</p>
                    </div>
                  )}
                  {shown.map((q) => {
                    const on = focus === q.task.id;
                    const maybe = m.states.get(q.task.id)?.status === 'maybe';
                    const here = q.task.objectives.map((o, i) => ({ o, i })).filter(({ i }) => objectiveOn(q.task, i, mapId));
                    const left = here.filter(({ o }) => !o.optional && !p.objectives[o.id]).length;
                    const mates = around.shared.get(q.task.id);
                    return (
                      <div className={`mq${on ? ' on' : ''}`} key={q.task.id} ref={rowRef(q.task.id)}>
                        <button
                          type="button"
                          onClick={() => {
                            const next = on ? null : q.task.id;
                            setFocus(next);
                            if (next) flyTo(q.pins);
                          }}
                          aria-expanded={on}
                        >
                          <Av trader={m.trader.get(q.task.traderId)} />
                          <span className="grow">
                            <b>{q.task.name}</b>
                            <small>
                              {m.started.has(q.task.id) ? `${t('status.started')} · ` : maybe && `${t('status.maybe')} · `}
                              {left ? t('map.objectivesLeft', { count: left }) : t('map.allTicked')} · {t('map.places', { count: q.pins.length })}
                            </small>
                            {mates && (
                              <small className="mates">
                                <FriendDots friends={mates} />
                                {t('map.alsoFriends', { names: nameList(i18n.language, mates.map((f) => f.name)) })}
                              </small>
                            )}
                          </span>
                          <Ico n={on ? 'up' : 'down'} className="sm" />
                        </button>
                        {on && (
                          <>
                            <ul className="objs" lang="en">
                              {here.map(({ o, i }) => {
                                // The places linked to this objective: a button shows them on the map.
                                const at = q.pins.flatMap((pin, k) => (pinObjectives(pin).includes(i) ? [k] : []));
                                return (
                                  <li key={o.id} className={`obj${p.objectives[o.id] ? ' done' : ''}${at.length ? ' at' : ''}`}>
                                    <Chk on={!!p.objectives[o.id]} onChange={() => toggleObjective(o.id)} label={t('detail.tick')} />
                                    <span className="tx">
                                      <Ico n={objectiveIcon(o.type)} className="sm" /> {o.description}
                                    </span>
                                    {at.length > 0 && (
                                      <button
                                        type="button"
                                        className="btn ghost ic sm go"
                                        aria-label={t('map.showPlaces', { count: at.length })}
                                        title={t('map.showPlaces', { count: at.length })}
                                        onClick={() => {
                                          setSel({ type: 'pin', taskId: q.task.id, index: at[0] });
                                          flyTo(at.map((k) => q.pins[k]));
                                        }}
                                      >
                                        <Ico n="pin" className="sm" />
                                      </button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                            {q.pins.some((pin) => !pinObjectives(pin).some((j) => here.some(({ i }) => i === j))) && (
                              <div className="places">
                                {q.pins.map((pin, i) => (pinObjectives(pin).some((j) => here.some((h) => h.i === j)) ? null : (
                                  <button
                                    type="button"
                                    key={i}
                                    className="chip"
                                    title={`${pin.title} (${reasonText(pin.reason)})`}
                                    onClick={() => {
                                      setSel({ type: 'pin', taskId: q.task.id, index: i });
                                      flyTo([pin]);
                                    }}
                                  >
                                    <Ico n="pin" />
                                    {pin.title.length > 34 ? `${pin.title.slice(0, 32)}…` : pin.title}
                                  </button>
                                )))}
                              </div>
                            )}
                            {!q.pins.length && <p className="mut small">{q.pictures.length ? t('map.noPinsPictures') : t('map.noPins')}</p>}
                            {q.pictures.length > 0 && (
                              <div className="gal">
                                {q.pictures.map((x) => (
                                  <button
                                    type="button"
                                    key={x.url}
                                    onClick={() => ui.set({ lightbox: { src: wikiThumb(x.url, 1600), caption: x.caption } })}
                                    aria-label={x.caption ?? t('map.showPicture')}
                                  >
                                    <img src={wikiThumb(x.url, 360)} alt={x.caption ?? ''} loading="lazy" />
                                  </button>
                                ))}
                              </div>
                            )}
                            <div className="foot">
                              <a className="btn sm" href={href('quests', q.task.id)}>
                                {t('map.details')}
                              </a>
                              <button type="button" className="btn sm ok" onClick={() => setTaskMark(m, q.task.id, 'done')}>
                                <Ico n="check" className="sm" />
                                {t('status.done')}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                  {around.theirs.length > 0 && (
                    <div className="frq">
                      <h4 className="lbl">{t('map.friendQuests')}</h4>
                      <p className="mut small">{t('map.friendQuestsHelp')}</p>
                      {around.theirs.map((q) => {
                        const on = focus === q.task.id;
                        return (
                          <div className={`mq fr${on ? ' on' : ''}`} key={q.task.id} ref={rowRef(q.task.id)}>
                            <button
                              type="button"
                              aria-pressed={on}
                              onClick={() => {
                                const next = on ? null : q.task.id;
                                setFocus(next);
                                if (next) flyTo(q.pins);
                              }}
                            >
                              <Av trader={m.trader.get(q.task.traderId)} />
                              <span className="grow">
                                <b>{q.task.name}</b>
                                <small className="mates">
                                  <FriendDots friends={q.friends} />
                                  {nameList(i18n.language, q.friends.map((f) => f.name))} · {t('map.places', { count: q.pins.length })}
                                </small>
                              </span>
                              <Ico n="pin" className="sm" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
              {tab === 'bring' && (
                <div className="mbring">
                  {!bring.length && <p className="mut">{t('map.nothingToBring')}</p>}
                  {bring.map(({ item, count }) => (
                    <div className="bringitem" key={item.id}>
                      <ItemIcon item={item} size={30} />
                      <span className="grow">{item.name}</span>
                      {count > 1 && <span className="x">×{count}</span>}
                    </div>
                  ))}
                </div>
              )}
              {tab === 'items' && (
                <div className="mitems">
                  <p className="mut small">{t('map.itemsHint')}</p>
                  {items.map((n) => {
                    const have = p.items[n.key] ?? 0;
                    return (
                      <div className={`need${have >= n.count ? ' full' : ''}`} key={n.key}>
                        <ItemIcon item={n.item} size={30} />
                        <div>
                          <div className="nm">
                            {n.item.shortName ?? n.item.name} {n.foundInRaid && <Fir />}
                          </div>
                          {found[n.item.id]?.length > 0 &&
                            (() => {
                              const places = found[n.item.id];
                              const text = `${places.slice(0, 3).join(' · ')}${places.length > 3 ? ' …' : ''}`;
                              const here = placesHere(n);
                              return here.types.length || here.caches ? (
                                <button type="button" className="src places" onClick={() => showPlaces(n)} aria-label={t('map.lootShow', { item: n.item.name })} title={places.join(' · ')}>
                                  <Ico n="target" className="sm" />
                                  <span lang="en">{text}</span>
                                </button>
                              ) : (
                                <div className="src" lang="en" title={places.join(' · ')}>
                                  {text}
                                </div>
                              );
                            })()}
                        </div>
                        <span className="cnt">
                          <Step sm value={Math.min(have, n.count)} max={n.count} onChange={(v) => setCollected(n.key, v)} label={n.item.name} />
                          <span className="of">
                            {Math.min(have, n.count)}
                            <small>/{n.count}</small>
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {tab === 'about' && <About map={info.map} />}
            </div>
          </>
        )}
      </section>

      {picker && (
        <div className="float mpick" role="dialog" aria-label={t('map.choose')}>
          {m.maps.map((x) => (
            <button
              type="button"
              key={x.map.id}
              aria-current={x.map.id === mapId}
              onClick={() => {
                setPicker(false);
                go('map', x.map.id);
              }}
            >
              {x.plan ? <img src={wikiThumb(x.plan.image, 240)} alt="" loading="lazy" /> : <span className="noimg" />}
              <span className="grow">
                <b>{x.map.name}</b>
                <small>{x.quests.length ? t('map.pickerQuests', { count: x.quests.length, open: x.open }) : t('map.pickerNone')}</small>
              </span>
              {x.quests.length > 0 && <span className="cnt">{x.quests.length}</span>}
            </button>
          ))}
        </div>
      )}

      {plan && (
        <div className="ovl mtools">
          <div className="float grp">
            <button type="button" aria-pressed={layerPanel} onClick={() => setLayerPanel(!layerPanel)} title={t('map.layers')} aria-label={t('map.layers')}>
              <Ico n="layers" />
            </button>
            <button
              type="button"
              aria-pressed={raid}
              onClick={() => (raid ? endRaid() : startRaid())}
              title={t('map.raidTitle')}
              aria-label={t('map.raidMode')}
            >
              <Ico n="raid" />
            </button>
            {(canShow || shots.on) && (
              <button type="button" aria-pressed={shots.on} onClick={() => (shots.on ? stopShots() : void showMe())} title={t('map.meTitle')} aria-label={t('map.me')}>
                <Ico n="me" />
              </button>
            )}
            <button type="button" onClick={toggleFull} aria-pressed={full} title={full ? t('map.exitFull') : t('map.full')} aria-label={full ? t('map.exitFull') : t('map.full')}>
              <Ico n={full ? 'shrink' : 'expand'} />
            </button>
            <button type="button" onClick={() => controls.current?.zoomIn()} title={t('map.zoomIn')} aria-label={t('map.zoomIn')}>
              <Ico n="plus" />
            </button>
            <button type="button" onClick={() => controls.current?.zoomOut()} title={t('map.zoomOut')} aria-label={t('map.zoomOut')}>
              <Ico n="minus" />
            </button>
            <button type="button" onClick={() => controls.current?.fit()} title={t('map.fitTitle')} aria-label={t('map.fitTitle')}>
              <Ico n="target" />
            </button>
            <button
              type="button"
              onClick={() => setQuality(quality === 'fast' ? 'sharp' : 'fast')}
              title={quality === 'fast' ? t('map.qualityFast') : t('map.qualitySharp')}
              aria-label={`${t('settings.quality')}: ${quality === 'fast' ? t('map.fastShort') : t('map.sharpShort')}`}
            >
              <span className="qual">{quality === 'fast' ? t('map.fastShort') : t('map.sharpShort')}</span>
            </button>
          </div>
          {layerPanel && (
            <div className="float layers">
              <h4>
                {t('map.layers')}
                <button type="button" className="btn ghost ic sm" onClick={() => setLayerPanel(false)} aria-label={t('map.closeLayers')}>
                  <Ico n="close" className="sm" />
                </button>
              </h4>
              <div className="presets">
                {PRESETS.map((pr) => (
                  <button type="button" key={pr.id} onClick={() => setLayers(new Set(pr.layers))}>
                    {t(`map.preset.${pr.id}`)}
                  </button>
                ))}
                {(lootTypes.length > 0 || lootCaches) && (
                  <button type="button" onClick={showNeeded} title={t('map.preset.needTitle')}>
                    {t('map.preset.need')}
                  </button>
                )}
              </div>
              {LAYERS.map((l) => {
                const all = plan.markers.filter((mk) => l.kinds.includes(mk.kind));
                const shownHere = l.id === 'containers' && boxes.size ? all.filter((mk) => boxes.has(boxType(mk))) : all;
                // The cultists' areas count once each, however many circles cover one.
                const areas = l.id === 'cultists' ? new Set(plan.cultists?.areas.map((a) => a.title)).size : 0;
                const n = l.id === 'quests' ? pins.length : l.id === 'friends' ? friendPins.length : shownHere.length + areas;
                const here = all.length > 0 || l.id === 'quests' || (l.id === 'cultists' && !!plan.cultists);
                if (l.id === 'friends' ? !friendPins.length : !here) return null;
                const on = layers.has(l.id);
                // The containers' types, the most common first, to show only some of them.
                const types =
                  l.id === 'containers' && on
                    ? [...all.reduce((count, mk) => count.set(boxType(mk), (count.get(boxType(mk)) ?? 0) + 1), new Map<string, number>())].sort(
                        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
                      )
                    : [];
                const row = (
                  <button
                    type="button"
                    key={l.id}
                    className="lyr"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => {
                      const next = new Set(layers);
                      if (on) next.delete(l.id);
                      else next.add(l.id);
                      setLayers(next);
                    }}
                  >
                    <span dangerouslySetInnerHTML={{ __html: glyphSvg(l.glyph, l.color) }} style={{ display: 'contents' }} />
                    <span className="grow">{t(`map.layer.${l.id}`)}</span>
                    <span className="n">{n}</span>
                  </button>
                );
                if (types.length < 2) return row;
                return (
                  <div key={l.id}>
                    {row}
                    <div className="boxes" role="group" aria-label={t('map.boxTypes')}>
                      <button type="button" aria-pressed={!boxes.size} onClick={() => setBoxes(new Set())}>
                        {t('map.allBoxes')}
                      </button>
                      {lootTypes.length > 0 && (
                        <button
                          type="button"
                          aria-pressed={boxes.size === lootTypes.length && lootTypes.every((type) => boxes.has(type))}
                          onClick={() => setBoxes(new Set(lootTypes))}
                          title={t('map.preset.needTitle')}
                        >
                          <Ico n="items" className="sm" />
                          {t('map.lootBoxes')}
                        </button>
                      )}
                      {types.map(([type, count]) => {
                        const needed = loot.get(placeKey(type))?.length ?? 0;
                        return (
                          <button
                            type="button"
                            key={type}
                            aria-pressed={boxes.has(type)}
                            onClick={() => {
                              const next = new Set(boxes);
                              if (next.has(type)) next.delete(type);
                              else next.add(type);
                              setBoxes(next);
                            }}
                            title={needed ? t('map.lootHere', { count: needed }) : undefined}
                          >
                            <span lang="en">{type}</span> <span className="n">{count}</span>
                            {needed > 0 && (
                              <>
                                <span className="need" aria-hidden="true">
                                  <Ico n="items" className="sm" />
                                  {needed}
                                </span>
                                <span className="sr">, {t('map.lootHere', { count: needed })}</span>
                              </>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {plan.cultists && layers.has('cultists') && (
                <p className="lnote">
                  <Ico n="info" className="sm" />
                  <span>
                    {t('map.cultistsWiki')}{' '}
                    <span lang="en">
                      {plan.cultists.text} {plan.cultists.when}
                    </span>
                  </span>
                </p>
              )}
              {plan.cachesUnmarked && (
                <p className="lnote">
                  <Ico n="info" className="sm" />
                  <span>{t('map.cachesUnmarked', { map: info.map.name })}</span>
                </p>
              )}
              <p className="lnote">
                <Ico n="info" className="sm" />
                {plan.hand ? <HandNote hand={plan.hand} map={info.map.name} /> : <span>{t('map.pinsNote')}</span>}
              </p>
            </div>
          )}
        </div>
      )}

      {selection && (
        <div className="ovl float selcard" role="region" aria-label={selection.title}>
          <button type="button" className="btn ghost ic sm x" onClick={() => setSel(null)} aria-label={t('common.close')}>
            <Ico n="close" className="sm" />
          </button>
          <span className="lbl">{selection.kicker}</span>
          <h4 lang="en">{selection.title}</h4>
          {'reason' in selection && selection.reason && <span className="mut small">{reasonText(selection.reason)}</span>}
          {selection.which && <span className="lbl which">{t('map.objectiveOf', selection.which)}</span>}
          {selection.text && (
            <p className="tx" lang="en">
              {selection.text}
            </p>
          )}
          {selection.loot.length > 0 && (
            <div className="mloot">
              <span className="lbl which">{t('map.lootTitle')}</span>
              <ul>
                {selection.loot.slice(0, 8).map((n) => (
                  <li key={n.item.id}>
                    <ItemIcon item={n.item} size={22} />
                    <a className="lnk grow" href={href('items', n.item.id)}>
                      {n.item.name}
                    </a>
                    {n.foundInRaid && <Fir />}
                    <span className="left">×{lootLeft(n)}</span>
                  </li>
                ))}
              </ul>
              {selection.loot.length > 8 && <span className="mut small">{t('map.lootMore', { count: selection.loot.length - 8 })}</span>}
            </div>
          )}
          {selection.choices.length > 0 && (
            <>
              <span className="lbl which">{t(selection.shared ? 'map.allOf' : 'map.oneOf')}</span>
              <ul className="objs" lang="en">
                {selection.choices.map((o) => (
                  <li key={o.id} className={`obj${p.objectives[o.id] ? ' done' : ''}`}>
                    <Chk on={!!p.objectives[o.id]} onChange={() => toggleObjective(o.id)} label={t('detail.tick')} />
                    <span className="tx">
                      <Ico n={objectiveIcon(o.type)} className="sm" /> {o.description}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {selection.image && (
            <button type="button" className="selimg" onClick={() => ui.set({ lightbox: { src: wikiThumb(selection.image!, 1600), caption: selection.title } })}>
              <img src={wikiThumb(selection.image, 480)} alt={selection.title} />
            </button>
          )}
          {selection.taskId && (
            <div className="acts">
              {selection.objective && (
                <button type="button" className={`btn sm${p.objectives[selection.objective.id] ? ' ok' : ''}`} onClick={() => toggleObjective(selection.objective!.id)}>
                  <Ico n="check" className="sm" />
                  {p.objectives[selection.objective.id] ? t('detail.ticked1') : t('detail.tick')}
                </button>
              )}
              <a className="btn sm ghost" href={href('quests', selection.taskId)}>
                {t('map.openQuest')}
              </a>
            </div>
          )}
        </div>
      )}

      {wide && !raid && plan && (
        <div className="ovl float mbottom">
          <span>
            <b>{t('map.sumQuests', { count: shown.length })}</b> · {t('map.places', { count: pins.length })} · {t('map.sumBring', { count: bring.length })}
          </span>
          <button type="button" className="btn sm pri" onClick={startRaid}>
            <Ico n="raid" className="sm" />
            {t('map.startRaid')}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * What a map made by hand is (scripts/data/hand-maps.json): a picture of the wiki's page with the
 * quests' places set by hand, and what the picture shows and leaves out (the data's own note, English).
 */
function HandNote({ hand, map }: { hand: NonNullable<MapPlan['hand']>; map: string }) {
  const { t } = useTranslation();
  const format = useFormat();
  return (
    <span>
      {t('map.handMap', { map, title: hand.picture, date: format.day(hand.made) })}
      {hand.note && <span lang="en"> {hand.note}</span>}
    </span>
  );
}

/** What the wiki says about the map: players, extracts, transits, bosses, keys and links. */
function About({ map }: { map: GameMap }) {
  const { t } = useTranslation();
  const format = useFormat();
  const m = useM();
  const plan = m.b.plans.get(map.id);
  const [picture, ...pictures] = map.pictures;
  const extracts = (faction: string) => map.extracts.filter((e) => e.faction === faction).length;
  const questKeys = map.keys.filter((k) => k.quest).length;
  const simplePlayers = !!map.players && /^\d+\s*[-–]\s*\d+$/.test(map.players);
  const questTotal = m.b.data.tasks.filter((task) => task.mapId === map.id || task.objectives.some((o) => o.mapIds.includes(map.id))).length;
  const seasonal = (map.notes ?? []).filter((n) => n.kind === 'seasonalChange');
  return (
    <div className="mabout">
      {picture && (
        <button type="button" className="mpic" onClick={() => useUI.getState().set({ lightbox: { src: picture.url, caption: picture.title } })}>
          <img src={picture.thumb} alt={t('map.pictureAlt', { title: picture.title, map: map.name })} loading="lazy" />
        </button>
      )}
      <h3>{t('map.about', { map: map.name })}</h3>
      {(simplePlayers || map.raidDuration) && (
        <p className="mut small">
          {[simplePlayers && t('map.players', { players: map.players }), map.raidDuration && t('map.duration', { minutes: map.raidDuration })]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {map.description && (
        <p className="mdesc" lang="en">
          {map.description}
        </p>
      )}
      {plan?.hand && (
        <p className="note">
          <Ico n="info" className="sm" />
          <HandNote hand={plan.hand} map={map.name} />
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
          <dd>{`${t('map.pmc')} ${extracts('pmc')} · ${t('map.scav')} ${extracts('scav')} · ${t('map.shared')} ${extracts('shared')}`}</dd>
        </div>
        <div>
          <dt>{t('map.transits')}</dt>
          <dd>{map.transits.map((tr) => m.mapName(tr.toMapId) ?? tr.name.replace(/^transit to\s+/i, '')).join(', ') || t('map.none')}</dd>
        </div>
        <div>
          <dt>{t('map.bosses')}</dt>
          <dd lang="en">
            {map.bosses.map((b) => (b.chance === undefined ? b.name : t('map.chance', { name: b.name, chance: format.percent(b.chance) }))).join(', ') ||
              t('map.none')}
          </dd>
        </div>
        <div>
          <dt>{t('map.keys')}</dt>
          <dd>{map.keys.length ? t('map.keyCount', { count: map.keys.length, quests: questKeys }) : t('map.none')}</dd>
        </div>
        {map.interactive && (
          <div>
            <dt>{t('map.marked')}</dt>
            <dd>{t('map.markedCounts', { locked: map.interactive.locked, caches: plan ? plan.markers.filter((mk) => mk.kind === 'cache').length : map.interactive.caches })}</dd>
          </div>
        )}
      </dl>

      {map.extracts.length + map.transits.length > 0 && (
        <details className="mlist">
          <summary>{t('map.exitList', { count: map.extracts.length + map.transits.length })}</summary>
          <ul className="mxl">
            {[...map.extracts, ...map.transits.map((tr) => ({ ...tr, faction: 'transit' as const }))].map((exit) => (
              <li key={`${exit.faction}-${exit.name}`}>
                <span className={`chip mfx ${exit.faction}`}>{t(`map.${exit.faction}`)}</span>
                <span className="mxn" lang="en">
                  {exit.image ? (
                    <button type="button" className="lnk" onClick={() => useUI.getState().set({ lightbox: { src: exit.image!, caption: exit.name } })}>
                      {exit.name}
                    </button>
                  ) : (
                    exit.name
                  )}
                </span>
                {(exit.singleUse || exit.always === false) && (
                  <span className="mxf">{[exit.always === false && t('map.notAlways'), exit.singleUse && t('map.singleUse')].filter(Boolean).join(' · ')}</span>
                )}
                {exit.requirement && (
                  <span className="mxr" lang="en">
                    {exit.requirement}
                  </span>
                )}
                {exit.note && (
                  <span className="mxr mut" lang="en">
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
                <ItemIcon item={key} size={24} />
                <a className="lnk" href={href('items', key.id)} lang="en">
                  {key.name}
                </a>
                {key.quest && <span className="chip">{t('map.questKey')}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {seasonal.map((n) => (
        <p key={n.text} className="note">
          <Ico n="info" className="sm" />
          <span>
            <b>{t('wiki.seasonal')}</b> <span lang="en">{n.text.charAt(0).toUpperCase() + n.text.slice(1)}</span>
          </span>
        </p>
      ))}

      <p className="mlinks">
        <span className="mut">{t('map.quests', { count: questTotal })}</span>
        {(plan?.wiki ?? map.interactive?.url) && (
          <a className="lnk" href={plan?.wiki ?? map.interactive?.url} target="_blank" rel="noreferrer">
            {t('map.interactive')} <Ico n="external" className="sm" />
          </a>
        )}
        {pictures.map((x) => (
          <a key={x.url} className="lnk" href={x.url} target="_blank" rel="noreferrer" lang="en">
            {x.title} <Ico n="external" className="sm" />
          </a>
        ))}
        {map.wiki && (
          <a className="lnk" href={map.wiki} target="_blank" rel="noreferrer">
            {t('map.wikiPage')} <Ico n="external" className="sm" />
          </a>
        )}
      </p>
    </div>
  );
}
