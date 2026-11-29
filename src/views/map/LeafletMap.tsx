/**
 * The wiki's map picture as a map to zoom and drag (Leaflet, CRS.Simple: one unit is one pixel of
 * the full-size picture), with the wiki's markers and the active quests' pins on top. Loaded on
 * demand: Leaflet is only needed here.
 */
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, type CSSProperties } from 'react';
import { wikiThumb } from '../../data/pictures.ts';
import type { MapPlan, QuestPin } from '../../data/types.ts';
import { GLYPHS, PIN_GLYPH, layerOf, type Glyph, type LayerId } from './layers.ts';

/** A quest pin, with the quest it belongs to. */
export interface PlacedPin {
  taskId: string;
  name: string;
  pin: QuestPin;
  /** The quest has pictures in its guide. */
  pictures: boolean;
}

/** What is chosen on the map: a quest (and maybe one of its pins) or a marker of the wiki. */
export type MapSelection = { type: 'quest'; taskId: string; pin?: number; fly?: boolean } | { type: 'marker'; index: number; fly?: boolean };

export interface MapLabels {
  zoomIn: string;
  zoomOut: string;
  fit: string;
  fitTitle: string;
  full: string;
  exitFull: string;
}

interface Props {
  plan: MapPlan;
  layers: Set<LayerId>;
  pins: PlacedPin[];
  selection: MapSelection | null;
  onSelect: (selection: MapSelection) => void;
  full: boolean;
  onFull: (full: boolean) => void;
  labels: MapLabels;
}

/** The first picture is this wide; a sharper one follows when the map is zoomed in past it. */
const FIRST = 2048;
const SHARP = 4096;

/** Room kept around what is shown, in pixels. */
const GAP = 24;

/**
 * Where the panel about the chosen quest or marker covers the map, in the map's pixels: over the
 * left side (wide screens), at the bottom (full screen on a phone), or nowhere (under the map).
 */
function coveredBy(map: L.Map) {
  const element = map.getContainer();
  const panel = element.parentElement?.querySelector<HTMLElement>('.mdet');
  if (!panel || getComputedStyle(panel).position !== 'absolute') return null;
  const box = element.getBoundingClientRect();
  const rect = panel.getBoundingClientRect();
  return {
    side: rect.width < box.width * 0.6,
    right: rect.right - box.left,
    top: rect.top - box.top,
    bottom: rect.bottom - box.top,
  };
}

/**
 * Flies to these points, in the part of the map the panel leaves free, as close as the map allows
 * (up to `maxZoom`), and with the map's picture filling the view where the points leave room for it.
 */
function flyBeside(map: L.Map, points: L.LatLng[], picture: L.LatLngBounds, maxZoom: number) {
  const size = map.getSize();
  if (!size.x || !size.y) return;
  const panel = coveredBy(map);
  const topLeft = L.point(panel?.side ? panel.right + GAP : GAP, GAP);
  const bottomRight = L.point(GAP, panel && !panel.side ? size.y - panel.top + GAP : GAP);
  const room = topLeft.add(bottomRight);
  let zoom = Math.min(maxZoom, map.getBoundsZoom(L.latLngBounds(points).pad(0.4), false, room));
  // Points spread wider than the free part holds even at the farthest zoom (a quest across the
  // whole map, beside a wide panel): further out, so that none stays under the panel or off the edge.
  const spread = L.latLngBounds(points);
  const free = size.subtract(room);
  const width = spread.getEast() - spread.getWest();
  const height = spread.getNorth() - spread.getSouth();
  const needed = Math.log2(Math.min(width ? free.x / width : Infinity, height ? free.y / height : Infinity));
  if (free.x > 0 && free.y > 0 && needed < zoom) {
    zoom = needed;
    if (zoom < map.getMinZoom()) map.setMinZoom(zoom);
  }
  const at = points.map((p) => map.project(p, zoom));
  const start = map.project(picture.getNorthWest(), zoom);
  const end = map.project(picture.getSouthEast(), zoom);
  // Per axis, where the view starts: with the points in the middle of the free part, moved so that
  // the picture covers the view (or sits in its middle when it is smaller), as far as the points
  // stay in the free part.
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const axis = (low: number, high: number, free0: number, free1: number, pic0: number, pic1: number, view: number) => {
    const [min, max] = [high - free1, low - free0];
    let origin = (min + max) / 2;
    origin = pic1 - pic0 >= view ? clamp(origin, pic0, pic1 - view) : (pic0 + pic1 - view) / 2;
    return (min <= max ? clamp(origin, min, max) : (min + max) / 2) + view / 2;
  };
  const xs = at.map((p) => p.x);
  const ys = at.map((p) => p.y);
  const center = L.point(
    axis(Math.min(...xs), Math.max(...xs), topLeft.x, size.x - bottomRight.x, start.x, end.x, size.x),
    axis(Math.min(...ys), Math.max(...ys), topLeft.y, size.y - bottomRight.y, start.y, end.y, size.y),
  );
  // Beside a wide panel the view can reach past the limits for dragging, and Leaflet would pull it
  // back over the points: the limits take the view in.
  const half = size.divideBy(2);
  const view = L.latLngBounds(map.unproject(center.subtract(half), zoom), map.unproject(center.add(half), zoom));
  const limits = map.options.maxBounds;
  if (limits instanceof L.LatLngBounds && !limits.contains(view)) {
    map.setMaxBounds(L.latLngBounds(limits.getSouthWest(), limits.getNorthEast()).extend(view));
  }
  map.flyTo(map.unproject(center, zoom), zoom, { duration: 0.6 });
}

function icon(glyph: Glyph, color: string, size: number, options: { selected?: boolean; dim?: boolean; dot?: boolean; quest?: boolean } = {}) {
  const classes = ['mk', options.quest && 'mq', options.selected && 'sel', options.dim && 'dim'].filter(Boolean).join(' ');
  return L.divIcon({
    className: classes,
    iconSize: [size, size],
    html:
      `<svg viewBox="-13 -13 26 26" width="${size}" height="${size}" style="color:${color}" aria-hidden="true">` +
      `${options.selected ? '<circle class="ring" r="12"/>' : ''}<circle class="halo" r="12"/>` +
      `<g transform="scale(0.8)">${GLYPHS[glyph]}</g>` +
      `${options.dot ? '<circle class="cb" cx="9" cy="-9" r="3.8"/>' : ''}</svg>`,
  });
}

export default function LeafletMap({ plan, layers, pins, selection, onSelect, full, onFull, labels }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const groupRef = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  const at = (x: number, y: number) => L.latLng(-y, x);

  // The map, once per plan (the parent keys this component by map).
  useEffect(() => {
    const element = box.current;
    if (!element) return undefined;
    const bounds = L.latLngBounds([-plan.height, 0], [0, plan.width]);
    const map = L.map(element, {
      crs: L.CRS.Simple,
      zoomControl: false,
      attributionControl: false,
      // Any zoom, so the whole map fits the box exactly.
      zoomSnap: 0,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 110,
      minZoom: -8,
      maxZoom: 4,
      maxBoundsViscosity: 0.8,
    });
    L.imageOverlay(wikiThumb(plan.image, FIRST), bounds, { className: 'mbase' }).addTo(map);
    map.fitBounds(bounds);
    const fit = map.getZoom();
    map.setMinZoom(fit - 0.5);
    // Up to about three times the sharpest picture.
    map.setMaxZoom(Math.max(fit + 1, Math.log2(Math.min(plan.width, SHARP) / plan.width) + 1.5));
    map.setMaxBounds(bounds.pad(0.25));
    // A box higher than the picture (on a phone): fill its height, and drag sideways for the rest.
    const size = map.getSize();
    const cover = map.getBoundsZoom(bounds, true);
    if (size.y / size.x > plan.height / plan.width && cover - fit <= 1.2) map.setView(bounds.getCenter(), cover, { animate: false });
    let sharp = plan.width <= FIRST;
    const sharpen = () => {
      if (sharp || 2 ** map.getZoom() * plan.width < FIRST * 1.3) return;
      sharp = true;
      L.imageOverlay(wikiThumb(plan.image, Math.min(plan.width, SHARP)), bounds, { className: 'mbase' }).addTo(map);
    };
    map.on('zoomend', sharpen);
    groupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      groupRef.current = null;
    };
  }, [plan]);

  // Markers and pins.
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    group.clearLayers();
    plan.markers.forEach((marker, index) => {
      const layer = layerOf(marker.kind);
      if (!layers.has(layer.id)) return;
      const selected = selection?.type === 'marker' && selection.index === index;
      const m = L.marker(at(marker.x, marker.y), {
        icon: icon(layer.glyph, layer.color, layer.small ? 16 : 26, { selected, dot: !!marker.image }),
        title: marker.title,
        riseOnHover: true,
        zIndexOffset: selected ? 2000 : 0,
      });
      m.on('click', () => select.current({ type: 'marker', index }));
      group.addLayer(m);
    });
    if (!layers.has('quests')) return;
    const chosen = selection?.type === 'quest' ? selection.taskId : null;
    pins.forEach(({ taskId, name, pin, pictures }, index) => {
      const selected = chosen === taskId;
      const m = L.marker(at(pin.x, pin.y), {
        icon: icon(selected ? PIN_GLYPH[pin.reason] : 'quest', 'var(--c-quest)', selected ? 32 : 28, {
          quest: true,
          selected,
          dim: !!chosen && !selected,
          dot: pictures,
        }),
        title: `${name}: ${pin.title}`,
        riseOnHover: true,
        zIndexOffset: selected ? 3000 : 1000,
      });
      m.on('click', () => select.current({ type: 'quest', taskId, pin: index }));
      group.addLayer(m);
      // The area a guide picture marks, around its pin.
      if (selected && pin.r) group.addLayer(L.circle(at(pin.x, pin.y), { radius: pin.r, className: 'mzone', interactive: false }));
    });
  }, [plan, layers, pins, selection]);

  // Full screen changes the map's size (before the selection is shown again, below).
  useEffect(() => {
    mapRef.current?.invalidateSize();
    if (!full) return undefined;
    const leave = (event: KeyboardEvent) => event.key === 'Escape' && onFull(false);
    window.addEventListener('keydown', leave);
    return () => window.removeEventListener('keydown', leave);
  }, [full, onFull]);

  // Show what was chosen beside the panel that tells about it: fly there when it was just chosen in
  // a list or the map went full screen (or back), or else move it out from under the panel when it
  // was clicked on the map.
  const shown = useRef<MapSelection | null>(null);
  const wasFull = useRef(full);
  useEffect(() => {
    const map = mapRef.current;
    const fresh = shown.current !== selection;
    const resized = wasFull.current !== full;
    shown.current = selection;
    wasFull.current = full;
    if (!map || !selection) return;
    const points =
      selection.type === 'marker'
        ? [plan.markers[selection.index]].filter(Boolean).map((m) => at(m.x, m.y))
        : pins.filter((p, i) => p.taskId === selection.taskId && (selection.pin === undefined || selection.pin === i)).map((p) => at(p.pin.x, p.pin.y));
    if (!points.length) return;
    if ((selection.fly && fresh) || resized) {
      const size = map.getSize();
      const fit = Math.log2(Math.min(size.x / plan.width, size.y / plan.height));
      flyBeside(map, points, L.latLngBounds([-plan.height, 0], [0, plan.width]), Math.min(map.getMaxZoom(), fit + 2.5));
      return;
    }
    const panel = coveredBy(map);
    const point = map.latLngToContainerPoint(points[0]);
    if (!panel || point.x > panel.right + GAP || point.y < panel.top - GAP || point.y > panel.bottom + GAP) return;
    map.panBy(panel.side ? [point.x - panel.right - 2 * GAP, 0] : [0, point.y - panel.top + 2 * GAP]);
  }, [plan, pins, selection, full]);

  return (
    <>
      {/* As wide as the box, and as high as the map's shape asks, within limits (app.css). */}
      <div ref={box} className="lmap" style={{ '--ar': `${plan.width} / ${plan.height}` } as CSSProperties} />
      <div className="mctl">
        <button type="button" className="btn" aria-label={labels.zoomIn} onClick={() => mapRef.current?.zoomIn()}>
          +
        </button>
        <button type="button" className="btn" aria-label={labels.zoomOut} onClick={() => mapRef.current?.zoomOut()}>
          −
        </button>
        <button
          type="button"
          className="btn"
          title={labels.fitTitle}
          onClick={() => mapRef.current?.flyToBounds(L.latLngBounds([-plan.height, 0], [0, plan.width]), { duration: 0.5 })}
        >
          {labels.fit}
        </button>
        <button type="button" className={full ? 'btn on' : 'btn'} aria-label={full ? labels.exitFull : labels.full} onClick={() => onFull(!full)}>
          <svg viewBox="0 0 24 24" className="i" aria-hidden="true">
            <path
              d={full ? 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5' : 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </>
  );
}
