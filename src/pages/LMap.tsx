/**
 * The wiki's map picture as a zoomable map (Leaflet, CRS.Simple: one unit is one pixel of the
 * full-size picture), with the wiki's markers by layer and the open quests' places on top. Loaded
 * on demand: Leaflet is only needed here.
 */
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type RefObject } from 'react';
import { wikiThumb } from '../data/pictures.ts';
import type { MapPlan, QuestPin } from '../data/types.ts';
import { GLYPHS, LAYERS, PIN_GLYPH, boxType, layerOf, type Glyph, type LayerId } from '../map/layers.ts';
import type { MapQuality } from '../state/profile.ts';

export interface Placed {
  taskId: string;
  name: string;
  pin: QuestPin;
  index: number;
  done: boolean;
  /** A friends' quest (their layer): who has it, and the pin's colour (the first friend's). */
  who?: string;
  color?: string;
  /** Small dots for the friends who have this quest too (their colours). */
  dots?: string[];
}

/** A quest's pin, a marker of the wiki's, or one of the circles where cultists appear (`plan.cultists.areas`). */
export type Sel = { type: 'pin'; taskId: string; index: number } | { type: 'marker'; index: number } | { type: 'area'; index: number };

/** The player, from a screenshot: a point on the picture, where they look, and a key that changes with each screenshot. */
export interface Me {
  x: number;
  y: number;
  /** Degrees on the picture: 0 is right, 90 is down. */
  heading?: number;
  key: string;
  label: string;
}

/** A friend who shows where they are: a point on the picture, where they look, their colour and a label. */
export interface Mate {
  key: string;
  x: number;
  y: number;
  heading?: number;
  /** A style value (a friend colour). */
  color: string;
  /** Their name and how old the screenshot is. */
  label: string;
}

/** Buttons outside the map that move it. */
export interface MapControls {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
}

const SMALL = new Set(LAYERS.filter((l) => l.small).map((l) => l.id));
/** The width of the picture for each quality, never wider than the picture itself. */
const WIDTH: Record<MapQuality, number> = { fast: 2048, sharp: 4096 };

/** Up to three dots along a marker's lower edge, in the friends' colours. */
const friendDots = (dots: string[] = []) =>
  dots
    .slice(0, 3)
    .map((c, i, all) => `<circle class="fd" cx="${(i - (all.length - 1) / 2) * 7}" cy="11" r="3.4" style="fill:${c}"/>`)
    .join('');

function icon(glyph: Glyph, color: string, size: number, o: { sel?: boolean; dim?: boolean; quest?: boolean; done?: boolean; dots?: string[] } = {}) {
  const cls = ['mk', o.quest && !o.done && 'mq', o.sel && 'sel', o.dim && 'dim', o.done && 'done'].filter(Boolean).join(' ');
  return L.divIcon({
    className: cls,
    iconSize: [size, size],
    html:
      `<svg viewBox="-13 -13 26 26" width="${size}" height="${size}" style="color:${color}" aria-hidden="true">` +
      `${o.sel ? '<circle class="ring" r="12.5"/>' : ''}<circle class="halo" r="12"/>` +
      `<g transform="scale(0.8)">${GLYPHS[glyph]}</g>` +
      `${o.done ? '<circle class="cb" cx="9" cy="-9" r="4"/>' : ''}${friendDots(o.dots)}</svg>`,
  });
}

const at = (x: number, y: number) => L.latLng(-y, x);

/** The player: a white dot with a beam where they look, fading outwards. */
function meIcon(heading: number | undefined) {
  const beam =
    heading === undefined
      ? ''
      : '<defs><radialGradient id="mebeam" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="27"><stop offset="0.3" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0.08"/></radialGradient></defs>' +
        `<path class="beam" fill="url(#mebeam)" transform="rotate(${Math.round(heading)})" d="M0 0L23.4-13.5A27 27 0 0 1 23.4 13.5Z"/>`;
  return L.divIcon({
    className: 'me',
    iconSize: [56, 56],
    html: `<svg viewBox="-28 -28 56 56" width="56" height="56" aria-hidden="true">${beam}<circle class="pulse" r="8"/><circle class="out" r="8"/><circle class="in" r="4"/></svg>`,
  });
}

/** A friend: a dot in their colour with a beam where they look, without the player's pulse. */
function mateIcon(heading: number | undefined, color: string) {
  const beam = heading === undefined ? '' : `<path class="beam" transform="rotate(${Math.round(heading)})" d="M0 0L19.9-11.5A23 23 0 0 1 19.9 11.5Z"/>`;
  return L.divIcon({
    className: 'mate',
    iconSize: [48, 48],
    html: `<svg viewBox="-24 -24 48 48" width="48" height="48" style="color:${color}" aria-hidden="true">${beam}<circle class="out" r="7"/><circle class="in" r="2.6"/></svg>`,
  });
}

/**
 * A label as plain text: Leaflet would read a string as HTML, and the titles come from the wiki,
 * which anyone can edit (and a friend's name from their share).
 */
const text = (s: string) => {
  const span = document.createElement('span');
  span.textContent = s;
  return span;
};

interface Props {
  plan: MapPlan;
  quality: MapQuality;
  layers: Set<LayerId>;
  /** The container types to show; none shows all. */
  boxes?: Set<string>;
  pins: Placed[];
  sel: Sel | null;
  focus: string | null;
  onSelect: (s: Sel | null) => void;
  /** Changes when the map should fly: to these points. */
  fly: { key: number; points: { x: number; y: number }[] } | null;
  /** Room the side panel and the tools take, in pixels: [left, bottom, right]. */
  room: [number, number, number];
  /** A phone: the map starts zoomed in to fill the screen, around the open quests, with smaller markers. */
  compact?: boolean;
  /** The player, from a screenshot: the map moves to them when a new one comes. */
  me?: Me | null;
  /** Friends who show where they are, from their screenshots (the map does not move to them). */
  mates?: Mate[];
  controlsRef: RefObject<MapControls | null>;
}

/** How much smaller the markers are on a phone. */
const COMPACT = 0.8;
/** How far a phone's first view may zoom in past the whole map (2^1.5: about three times as large). */
const COVER_MAX = 1.5;

export default function LMap({ plan, quality, layers, boxes, pins, sel, focus, onSelect, fly, room, compact = false, me, mates, controlsRef }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlay = useRef<L.ImageOverlay | null>(null);
  const group = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  const roomRef = useRef(room);
  const compactRef = useRef(compact);
  const pinsRef = useRef(pins);
  const fitRef = useRef<((animate?: boolean) => void) | null>(null);
  const limitRef = useRef<(() => void) | null>(null);
  useImperativeHandle(
    controlsRef,
    () => ({ zoomIn: () => mapRef.current?.zoomIn(0.75), zoomOut: () => mapRef.current?.zoomOut(0.75), fit: () => fitRef.current?.(true) }),
    [],
  );
  useLayoutEffect(() => {
    select.current = onSelect;
    roomRef.current = room;
    compactRef.current = compact;
    pinsRef.current = pins;
  });
  const bounds = L.latLngBounds([-plan.height, 0], [0, plan.width]);

  useEffect(() => {
    const map = L.map(box.current!, {
      crs: L.CRS.Simple,
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 100,
      minZoom: -8,
      maxZoom: 3,
      maxBoundsViscosity: 0.8,
    });
    const b = L.latLngBounds([-plan.height, 0], [0, plan.width]);
    // The room the panel takes is part of the view: the map may be pulled up above the panel, and out
    // from under the tools, but not pulled back under them. The panel opens and closes, so this is
    // set again then.
    const limit = () => {
      const [left, bottom, right] = roomRef.current;
      const size = map.getSize();
      // The scale at which the whole map fits beside the panel and the tools.
      const scale = Math.min((size.x - left - right - 24) / plan.width, (size.y - bottom - 24) / plan.height);
      // A map without a size yet (hidden, or in tests) has no scale.
      const unit = Number.isFinite(scale) && scale > 0 ? 1 / scale : 0;
      map.setMaxBounds(
        L.latLngBounds([b.getSouth() - bottom * unit, b.getWest() - left * unit], [b.getNorth(), b.getEast() + right * unit]).pad(0.35),
      );
    };
    const fit = (animate = false) => {
      const [left, bottom, right] = roomRef.current;
      map.invalidateSize();
      map.setMinZoom(-8);
      limit();
      map.fitBounds(b, { paddingTopLeft: L.point(left + 12, 12), paddingBottomRight: L.point(right + 12, bottom + 12), animate });
      map.setMinZoom(map.getZoom() - 1);
    };
    // The first view. On a phone the whole map is a thin strip, so it starts zoomed in until the
    // picture fills the free height (at most COVER_MAX levels), centred on the open quests' places;
    // the fit button shows the whole map.
    const start = () => {
      fit();
      if (!compactRef.current) return;
      const [left, bottom, right] = roomRef.current;
      const size = map.getSize();
      const free = L.point(size.x - left - right - 24, size.y - bottom - 24);
      if (free.x <= 0 || free.y <= 0) return;
      const contain = map.getZoom();
      const cover = Math.log2(Math.max(free.x / plan.width, free.y / plan.height));
      const zoom = Math.min(Math.max(cover, contain), contain + COVER_MAX);
      if (zoom - contain < 0.05) return;
      // Around the player's own open places (not the friends').
      const own = pinsRef.current.filter((p) => !p.color);
      const open = own.filter((p) => !p.done);
      const spots = (open.length ? open : own).map((p) => at(p.pin.x, p.pin.y));
      const center = spots.length ? L.latLngBounds(spots).getCenter() : b.getCenter();
      // The free part of the screen is above the panel (and beside the tools): centre it there.
      const point = map.project(center, zoom).add(L.point((right - left) / 2, bottom / 2));
      map.setView(map.unproject(point, zoom), zoom, { animate: false });
    };
    start();
    const frame = requestAnimationFrame(() => start());
    group.current = L.layerGroup().addTo(map);
    map.on('click', () => select.current(null));
    mapRef.current = map;
    fitRef.current = fit;
    limitRef.current = limit;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => map.invalidateSize()) : null;
    ro?.observe(box.current!);
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      overlay.current = null;
      fitRef.current = null;
      limitRef.current = null;
    };
    // The room only matters for the first view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  useEffect(() => {
    const map = mapRef.current!;
    const width = Math.min(plan.width, WIDTH[quality]);
    const next = L.imageOverlay(wikiThumb(plan.image, width), L.latLngBounds([-plan.height, 0], [0, plan.width]), { className: 'mbase' });
    next.addTo(map);
    next.bringToBack();
    const old = overlay.current;
    overlay.current = next;
    if (old) next.once('load', () => old.remove());
  }, [plan, quality]);

  useEffect(() => {
    const g = group.current!;
    g.clearLayers();
    // Where cultists appear: circles below every marker (Leaflet draws shapes under the markers).
    if (layers.has('cultists')) {
      plan.cultists?.areas.forEach((area, index) => {
        const isSel = sel?.type === 'area' && sel.index === index;
        const c = L.circle(at(area.x, area.y), {
          radius: area.r,
          className: 'mcult',
          color: 'var(--c-cult)',
          weight: isSel ? 3 : 2,
          ...(isSel ? {} : { dashArray: '6 5' }),
          opacity: focus ? 0.35 : 0.9,
          fillOpacity: isSel ? 0.22 : focus ? 0.04 : 0.12,
        });
        c.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          select.current({ type: 'area', index });
        });
        c.bindTooltip(text(area.title), { direction: 'top', sticky: true, className: 'mlabel' });
        g.addLayer(c);
      });
    }
    plan.markers.forEach((mk, index) => {
      const layer = layerOf(mk.kind);
      if (!layers.has(layer.id)) return;
      if (layer.id === 'containers' && boxes?.size && !boxes.has(boxType(mk))) return;
      const size = Math.round((SMALL.has(layer.id) ? 16 : 24) * (compact ? COMPACT : 1));
      const isSel = sel?.type === 'marker' && sel.index === index;
      const m = L.marker(at(mk.x, mk.y), {
        icon: icon(layer.glyph, layer.color, isSel ? size + 6 : size, { sel: isSel, dim: !!focus }),
        keyboard: false,
        title: mk.title,
      });
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        select.current({ type: 'marker', index });
      });
      m.bindTooltip(text(mk.title), { direction: 'top', offset: [0, -size / 2], className: 'mlabel' });
      g.addLayer(m);
    });
    for (const p of pins) {
      // The player's quests on their layer; the friends' quests (with a colour) on theirs.
      if (!layers.has(p.color ? 'friends' : 'quests')) continue;
      const isSel = sel?.type === 'pin' && sel.taskId === p.taskId && sel.index === p.index;
      const dim = !!focus && focus !== p.taskId;
      const color = p.color ?? 'var(--c-quest)';
      const label = `${p.who ? `${p.who} · ` : ''}${p.name}: ${p.pin.title}`;
      // A friends' quest is smaller and below the player's own.
      const size = (isSel ? 38 : p.color ? 26 : 30) * (compact ? COMPACT : 1);
      const m = L.marker(at(p.pin.x, p.pin.y), {
        icon: icon(PIN_GLYPH[p.pin.reason], color, Math.round(size), {
          sel: isSel,
          dim,
          quest: true,
          done: p.done,
          dots: p.dots,
        }),
        zIndexOffset: isSel ? 2000 : dim ? 500 : p.color ? 900 : 1000,
        keyboard: false,
        title: label,
      });
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        select.current({ type: 'pin', taskId: p.taskId, index: p.index });
      });
      m.bindTooltip(text(label), { direction: 'top', offset: [0, -16], className: 'mlabel' });
      g.addLayer(m);
      if (p.pin.r && !p.done) {
        g.addLayer(
          L.circle(at(p.pin.x, p.pin.y), {
            radius: p.pin.r,
            className: 'mzone',
            color,
            weight: 1.5,
            opacity: dim ? 0.25 : 0.8,
            fillOpacity: dim ? 0.03 : 0.1,
            interactive: false,
          }),
        );
      }
    }
  }, [plan, layers, boxes, pins, sel, focus, compact]);

  // The player, above every marker; clicks go through to what lies below.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !me) return;
    const m = L.marker(at(me.x, me.y), { icon: meIcon(me.heading), zIndexOffset: 3000, interactive: false, keyboard: false, title: me.label }).addTo(map);
    return () => {
      m.remove();
    };
  }, [plan, me]);

  // Friends, under the player and above the markers, each with a label; clicks go through.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mates?.length) return;
    const shown = mates.map((f) => {
      const m = L.marker(at(f.x, f.y), { icon: mateIcon(f.heading, f.color), zIndexOffset: 2900, interactive: false, keyboard: false, title: f.label }).addTo(map);
      m.bindTooltip(text(f.label), { permanent: true, direction: 'right', offset: [10, 0], className: 'mlabel matelabel' });
      return m;
    });
    return () => {
      for (const m of shown) m.remove();
    };
  }, [plan, mates]);

  // A new screenshot moves the map to the player, in the part of the screen the panel leaves free.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !me) return;
    const [left, bottom, right] = roomRef.current;
    const zoom = map.getZoom();
    const point = map.project(at(me.x, me.y), zoom).add(L.point((right - left) / 2, bottom / 2));
    map.panTo(map.unproject(point, zoom), { duration: 0.5 });
    // Only a new screenshot moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.key]);

  // The panel opened or closed: the map may now be pulled up above it as far as it reaches.
  const [roomLeft, roomBottom, roomRight] = room;
  useEffect(() => limitRef.current?.(), [roomLeft, roomBottom, roomRight]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fly || !fly.points.length) return;
    const pts = fly.points.map((p) => at(p.x, p.y));
    const wide = L.latLngBounds(pts).pad(0.25);
    // Places spread over the whole map show the whole map, as it first opened: a view wider than the
    // map is pulled back by the max bounds, under a phone's panel.
    const target = L.latLngBounds(
      [Math.max(wide.getSouth(), bounds.getSouth()), Math.max(wide.getWest(), bounds.getWest())],
      [Math.min(wide.getNorth(), bounds.getNorth()), Math.min(wide.getEast(), bounds.getEast())],
    );
    const full = map.getBoundsZoom(bounds);
    map.flyToBounds(target, {
      paddingTopLeft: [room[0] + 30, 30],
      paddingBottomRight: [room[2] + 30, room[1] + 30],
      maxZoom: Math.min(map.getMaxZoom(), full + (pts.length > 1 ? 2.2 : 1.6)),
      duration: 0.6,
    });
    // Only a new fly key flies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fly?.key]);

  return <div ref={box} className="leaflet-host" style={{ position: 'absolute', inset: 0 }} />;
}
