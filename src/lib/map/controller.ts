import type { Feature } from 'geojson';
import type { GeoJSONSource, Map as MlMap, Marker } from 'maplibre-gl';
import { bearing, boundaryRing, circleRing, destination, haversine, type ForbiddenZone, type GameConfig, type LatLng, type PlayerView, type Role } from '@/engine';
import type { Lang } from '@/i18n';
import { contours } from '../contours';
import { drawHatch, drawPrints } from './icons';
import { mapStyle } from './style';

type Lib = typeof import('maplibre-gl');
type Ring = [number, number][];
const RED = '#ff4b3e';
const CYAN = '#00d4ff';
const AMBER = '#ffd60a';

const poly = (ring: Ring, holes: Ring[] = []): Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring, ...holes] } });
const lineOf = (points: LatLng[], properties = {}): Feature => ({
  type: 'Feature', properties, geometry: { type: 'LineString', coordinates: points.map((p) => [p.lng, p.lat]) },
});
const zoneRing = (z: ForbiddenZone): Ring =>
  z.kind === 'circle' ? circleRing(z.center, z.radiusM, 48) : [...z.points, z.points[0]].map((p) => [p.lng, p.lat]);

export interface MarkerSpec extends LatLng {
  id: string;
  kind: 'self' | 'player' | 'drop' | 'flare' | 'mission' | 'goal' | 'radar';
  role?: Role;
  label?: string;
  heading?: number | null;
  /** An opponent whose live position is showing. */
  alert?: boolean;
  /** Ground size, for markers that scale with the map. */
  radiusM?: number;
}

interface Live {
  marker: Marker;
  el: HTMLElement;
  spec: MarkerSpec;
  at: LatLng;
  key: string;
  /** Drawn size of a ground-sized marker. */
  px?: number;
}

interface Area {
  /** Full-size play area. */
  config: Pick<GameConfig, 'center' | 'radiusM' | 'outline' | 'zones'>;
  /** Boundary size right now. */
  radiusM: number;
  nextRadiusM?: number | null;
}

const SOURCES = ['mask', 'boundary', 'next', 'zones', 'draft', 'range', 'accuracy', 'reveals', 'mission', 'flares', 'prints', 'trails'] as const;
type SourceId = (typeof SOURCES)[number];

/** Owns one MapLibre map. React hands it data; it diffs markers and glides them between updates. */
export class MapController {
  readonly map: MlMap;
  /** The camera stays on "self" until the user drags the map. */
  follow = false;
  /** Seconds for a marker to close most of the gap to a new position. */
  glide = 0.18;
  onTap?: (p: LatLng) => void;
  onFollowChange?: (on: boolean) => void;
  onOffline?: () => void;
  private live = new Map<string, Live>();
  private ready = false;
  private queue: (() => void)[] = [];
  private raf = 0;
  /** The camera is being moved by `frame` itself. That fires `moveend` too, which must not start another round. */
  private stepping = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private tilesSeen = false;
  private topoDrawn = false;
  /** What each source holds now, so unchanged shapes never reach the GPU again. */
  private drawn = new Map<string, string>();
  /** Where the phone itself says it is, ahead of what the server last heard. */
  private here: (LatLng & { accuracy: number; heading: number | null }) | null = null;
  private rangeM: number | null = null;
  private area: { config: Area['config']; radiusM: number; next: number | null } | null = null;

  private constructor(private lib: Lib, el: HTMLElement, private center: LatLng, lang: Lang, zoom: number, font: string) {
    this.map = new lib.Map({
      container: el, style: mapStyle(lang, font), center: [center.lng, center.lat], zoom, minZoom: 2, maxZoom: 19.5,
      // Credited by <MapCredit> instead, where it cannot collide with the floating controls.
      // Fading street names would keep the map drawing for a third of a second after every small step.
      fadeDuration: 0,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, keyboard: false, maxPitch: 0,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.on('style.load', () => this.setup());
    this.map.on('click', (e) => this.onTap?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    this.map.on('dragstart', () => this.setFollow(false));
    this.map.on('data', (e) => {
      if ('sourceId' in e && e.sourceId === 'omt' && 'tile' in e && e.tile) this.tilesSeen = true;
    });
    this.map.on('error', (e) => {
      if (!this.tilesSeen) this.drawTopo();
      else if (process.env.NODE_ENV !== 'production') console.warn('[map]', e.error?.message);
    });
    this.map.on('move', this.onMove);
    // A drag or an animation held the camera; catch up with the player afterwards.
    this.map.on('moveend', this.wake);
  }

  static async create(el: HTMLElement, center: LatLng, lang: Lang, zoom = 16) {
    // next/font gives Heebo a generated name; the map has to ask for it by that name.
    const font = getComputedStyle(document.documentElement).getPropertyValue('--font-heebo').split(',')[0].replace(/["']/g, '').trim() || 'Heebo';
    const [lib] = await Promise.all([
      import('maplibre-gl'),
      // Labels are rasterised from this font, so it must be loaded before the first tile is.
      document.fonts?.load(`500 16px "${font}"`, 'אבA').catch(() => {}),
    ]);
    lib.setWorkerUrl(new URL('/maplibre/maplibre-gl-worker.mjs', location.href).href);
    return new MapController(lib, el, center, lang, zoom, font);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.map.remove();
  }

  private whenReady(fn: () => void) {
    if (this.ready) fn();
    else this.queue.push(fn);
  }

  private setup() {
    const m = this.map;
    for (const id of SOURCES) m.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addImage('hatch', drawHatch(), { pixelRatio: 2 });
    m.addImage('prints', drawPrints(), { pixelRatio: 2 });
    const line = (source: SourceId, color: string, width: number, o: { dash?: number[]; opacity?: number; blur?: number; id?: string } = {}) =>
      m.addLayer({
        id: o.id ?? `${source}-line`, type: 'line', source,
        paint: { 'line-color': color, 'line-width': width, 'line-opacity': o.opacity ?? 1, 'line-blur': o.blur ?? 0, ...(o.dash ? { 'line-dasharray': o.dash } : {}) },
      });
    const fill = (source: SourceId, color: string, opacity: number) =>
      m.addLayer({ id: `${source}-fill`, type: 'fill', source, paint: { 'fill-color': color, 'fill-opacity': opacity } });

    fill('mask', '#050608', 0.55);
    fill('zones', RED, 0.1);
    m.addLayer({ id: 'zones-hatch', type: 'fill', source: 'zones', paint: { 'fill-pattern': 'hatch' } });
    line('zones', RED, 2);
    fill('draft', RED, 0.18);
    line('draft', RED, 2.5, { dash: [2, 1.5] });
    line('next', CYAN, 1.5, { dash: [1, 3], opacity: 0.7 });
    line('boundary', CYAN, 14, { id: 'boundary-glow', opacity: 0.22, blur: 10 });
    line('boundary', CYAN, 3, { dash: [2.6, 1.8] });
    fill('flares', '#ffc27a', 0.2);
    line('flares', '#ffd9a8', 1.5);
    fill('reveals', RED, 0.22);
    line('reveals', RED, 12, { id: 'reveals-glow', opacity: 0.3, blur: 9 });
    line('reveals', RED, 3);
    fill('mission', AMBER, 0.24);
    line('mission', AMBER, 3);
    line('range', '#ffffff', 1.25, { dash: [2, 3], opacity: 0.5 });
    fill('accuracy', '#ffffff', 0.1);
    m.addLayer({
      id: 'trails-line', type: 'line', source: 'trails', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 3.5, 'line-opacity': 0.7 },
    });
    m.addLayer({
      id: 'prints', type: 'symbol', source: 'prints',
      layout: {
        'icon-image': 'prints', 'icon-rotate': ['get', 'h'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 18, 1],
      },
      paint: { 'icon-opacity': ['get', 'o'] },
    });
    this.ready = true;
    this.queue.splice(0).forEach((f) => f());
    if (!navigator.onLine) this.drawTopo();
  }

  private set(id: SourceId | 'topo', features: Feature[]) {
    const source = this.map.getSource(id) as GeoJSONSource | undefined;
    const next = JSON.stringify(features);
    if (!source || (this.drawn.get(id) ?? '[]') === next) return;
    this.drawn.set(id, next);
    source.setData({ type: 'FeatureCollection', features });
  }

  /** No street tiles: draw plausible ground instead, so distance and direction still read. */
  private drawTopo() {
    if (this.topoDrawn) return;
    this.topoDrawn = true;
    this.onOffline?.();
    this.whenReady(() => {
      const cell = 32;
      const n = 64;
      const nw = destination(destination(this.center, 0, (n * cell) / 2), 270, (n * cell) / 2);
      const dLat = destination(nw, 180, cell).lat - nw.lat;
      const dLng = destination(nw, 90, cell).lng - nw.lng;
      this.set('topo', contours(n, n, { seed: 5, scale: 0.11, levels: 14 }).map((c) =>
        lineOf(c.points.map(([x, y]) => ({ lng: nw.lng + x * dLng, lat: nw.lat + y * dLat })), { w: c.level % 4 === 0 ? 1.8 : 0.8 })));
    });
  }

  setArea(a: Area) {
    const was = this.area;
    const next = a.nextRadiusM ?? null;
    if (was && was.config === a.config && was.radiusM === a.radiusM && was.next === next) return;
    this.area = { config: a.config, radiusM: a.radiusM, next };
    this.whenReady(() => {
      const ring = boundaryRing(a.config, a.radiusM);
      this.set('boundary', [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }]);
      const p = 0.6;
      const outer = [[-p, -p], [p, -p], [p, p], [-p, p], [-p, -p]].map(([x, y]) => [a.config.center.lng + x, Math.max(-84, Math.min(84, a.config.center.lat + y))]) as Ring;
      this.set('mask', [poly(outer, [ring])]);
      this.set('next', a.nextRadiusM ? [poly(boundaryRing(a.config, a.nextRadiusM))] : []);
      this.set('zones', a.config.zones.map((z) => poly(zoneRing(z))));
    });
  }

  /** Corners of a forbidden shape still being drawn. */
  setDraft(points: LatLng[]) {
    this.whenReady(() => this.set('draft', points.length > 2 ? [poly([...points, points[0]].map((p) => [p.lng, p.lat]))] : points.length === 2 ? [lineOf(points)] : []));
  }

  fit(area: Pick<GameConfig, 'center' | 'radiusM' | 'outline'>, radiusM: number, padding: number | { top: number; bottom: number; left: number; right: number } = 28, animate = true) {
    const ring = boundaryRing(area, radiusM);
    const lng = ring.map((p) => p[0]);
    const lat = ring.map((p) => p[1]);
    this.map.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { padding, animate, duration: 700 });
  }

  setView(v: PlayerView, extra: { rangeM?: number | null; goal?: LatLng | null; missionTag?: string }) {
    this.setArea({ config: v.config, radiusM: v.boundary.radiusM, nextRadiusM: v.boundary.nextRadiusM });
    const at = v.me?.location;
    const me = at && this.here ? { ...this.here, heading: this.here.heading ?? at.heading } : at;
    this.rangeM = extra.rangeM ?? null;
    this.setAround(me ?? null, v.mode === 'live');
    this.setCircles('reveals', v.reveals);
    this.setCircles('mission', v.mission ? [v.mission] : []);
    this.setCircles('flares', v.flares.map((f) => ({ center: f, radiusM: f.radiusM })));
    this.setPrints(v.footprints.map((f) => ({ ...f, o: +(Math.max(0.3, Math.min(1, (f.expiresAt - v.now) / 45_000)) * (f.decoy ? 0.55 : 1)).toFixed(2) })));
    this.setMarkers([
      ...v.reveals.map((r) => ({ id: r.id, ...r.center, kind: 'radar' as const, radiusM: r.radiusM })),
      ...v.drops.map((d) => ({ ...d, kind: 'drop' as const })),
      ...v.flares.map((f) => ({ id: f.id, lat: f.lat, lng: f.lng, kind: 'flare' as const })),
      ...(v.mission ? [{ id: v.mission.id, ...v.mission.center, kind: 'mission' as const, label: extra.missionTag }] : []),
      ...(extra.goal ? [{ id: 'goal', ...extra.goal, kind: 'goal' as const }] : []),
      ...v.pins.map((p) => ({
        id: p.userId, lat: p.lat, lng: p.lng, kind: 'player' as const, role: p.role, label: p.nickname, alert: p.role !== v.me?.role && p.reason !== 'debug',
      })),
      ...(v.me && me ? [{ id: v.me.id, lat: me.lat, lng: me.lng, kind: 'self' as const, role: v.me.role, heading: me.heading }] : []),
    ]);
  }

  private setAround(me: (LatLng & { accuracy: number }) | null, live: boolean) {
    this.whenReady(() => {
      this.set('range', me && this.rangeM ? [poly(circleRing(me, this.rangeM))] : []);
      this.set('accuracy', me && me.accuracy > 8 && live ? [poly(circleRing(me, Math.round(me.accuracy / 4) * 4, 40))] : []);
    });
  }

  /** Straight from the sensor. Moves the dot in steps of 2 m, which is as fine as it gets, so standing still draws nothing. */
  moveSelf(f: LatLng & { accuracy: number }) {
    const was = this.here;
    if (was && haversine(was, f) < 2) return;
    this.here = { lat: f.lat, lng: f.lng, accuracy: f.accuracy, heading: was ? bearing(was, f) : null };
    const l = [...this.live.values()].find((x) => x.spec.kind === 'self');
    if (!l) return;
    l.spec = { ...l.spec, lat: f.lat, lng: f.lng, heading: this.here.heading ?? l.spec.heading };
    point(l);
    this.setAround(this.here, true);
    this.wake();
  }

  setPrints(list: (LatLng & { heading: number; o: number })[]) {
    this.whenReady(() => this.set('prints', list.map((f) => ({
      type: 'Feature', properties: { h: f.heading, o: f.o }, geometry: { type: 'Point', coordinates: [f.lng, f.lat] },
    }))));
  }

  setCircles(kind: 'reveals' | 'flares' | 'mission', list: { center: LatLng; radiusM: number }[]) {
    this.whenReady(() => this.set(kind, list.map((c) => poly(circleRing(c.center, c.radiusM)))));
  }

  setTrails(list: { color: string; points: LatLng[] }[]) {
    this.whenReady(() => this.set('trails', list.filter((t) => t.points.length > 1).map((t) => lineOf(t.points, { color: t.color }))));
  }

  setMarkers(specs: MarkerSpec[]) {
    const keep = new Set<string>();
    for (const s of specs) {
      keep.add(s.id);
      let l = this.live.get(s.id);
      if (l && l.spec.kind !== s.kind) {
        l.marker.remove();
        l = undefined;
      }
      if (!l) {
        const el = document.createElement('div');
        const marker = new this.lib.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(this.map);
        l = { marker, el, spec: s, at: { lat: s.lat, lng: s.lng }, key: '' };
        this.live.set(s.id, l);
      }
      l.spec = s;
      const key = keyOf(s);
      if (l.key !== key || !l.el.dataset.kind) {
        paint(l.el, s);
        l.key = key;
      }
      if (s.kind === 'self') point(l);
    }
    for (const [id, l] of this.live) {
      if (keep.has(id)) continue;
      l.marker.remove();
      this.live.delete(id);
    }
    this.onMove();
    this.wake();
  }

  setMissionTag(label?: string) {
    for (const l of this.live.values()) {
      if (l.spec.kind !== 'mission' || l.spec.label === label) continue;
      l.spec = { ...l.spec, label };
      l.el.textContent = label ?? '';
      l.key = keyOf(l.spec);
    }
  }

  setFollow(on: boolean) {
    if (this.follow === on) return;
    this.follow = on;
    this.onFollowChange?.(on);
    this.wake();
  }

  /** Ground-sized markers follow the zoom, and pulses outside the picture rest until they come back into it. */
  private onMove = () => {
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    for (const l of this.live.values()) {
      const s = l.spec;
      if (s.kind !== 'radar' && s.kind !== 'drop' && s.kind !== 'flare' && !s.alert) continue;
      const c = this.map.project([l.at.lng, l.at.lat]);
      let reach = 60;
      if (s.kind === 'radar') {
        const e = destination(s, 90, s.radiusM!);
        const px = Math.round((this.map.project([e.lng, e.lat]).x - c.x) * 2);
        if (l.px !== px) l.el.style.width = l.el.style.height = `${(l.px = px)}px`;
        reach += px / 2;
      }
      l.el.toggleAttribute('data-off', c.x < -reach || c.y < -reach || c.x > w + reach || c.y > h + reach);
    }
  };

  private wake = () => {
    if (this.raf || this.timer || this.stepping) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Glides markers and camera. Sleeps as soon as everything is in place; `wake` starts it again. */
  private frame = (t: number) => {
    this.raf = 0;
    let busy = false;
    const dt = Math.min(0.2, Math.max(0, (t - this.last) / 1000));
    this.last = t;
    const k = 1 - Math.exp(-dt / this.glide);
    let moved = false;
    let furthest = 0;
    for (const l of this.live.values()) {
      const s = l.spec;
      const far = haversine(l.at, s);
      furthest = Math.max(furthest, far);
      if (far > 0) {
        // The last 15 cm are less than a pixel.
        const jump = far > 120 || far < 0.15;
        l.at = jump ? { lat: s.lat, lng: s.lng } : { lat: l.at.lat + (s.lat - l.at.lat) * k, lng: l.at.lng + (s.lng - l.at.lng) * k };
        l.marker.setLngLat([l.at.lng, l.at.lat]);
        if (!jump) busy = true;
        moved = true;
      }
      // While the map moves on its own, `moveend` wakes this up again.
      if (this.follow && s.kind === 'self' && !this.map.isMoving()) {
        const c = this.map.getCenter();
        const d = haversine(c, l.at);
        if (d > 0.3) {
          furthest = Math.max(furthest, d);
          busy = true;
          this.stepping = true;
          this.map.setCenter(d > 1500 ? [l.at.lng, l.at.lat] : [c.lng + (l.at.lng - c.lng) * k, c.lat + (l.at.lat - c.lat) * k]);
          this.stepping = false;
        }
      }
    }
    if (moved) this.onMove();
    if (!busy || this.raf) return;
    // At a walk each frame would move the picture by a fraction of a pixel, and drawing the map is the most expensive thing here.
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.raf ||= requestAnimationFrame(this.frame);
    }, this.glide > 0.2 ? (furthest > 12 ? 20 : 55) : 0);
  };
}

function point({ el, spec }: Live) {
  const arrow = el.querySelector('i')!;
  arrow.hidden = spec.heading == null;
  arrow.style.transform = `rotate(${spec.heading ?? 0}deg)`;
}

const keyOf = (s: MarkerSpec) => [s.role, s.label, s.alert].join('|');

const CLASS: Record<MarkerSpec['kind'], string> = { self: 'pin', player: 'pin', drop: 'drop', flare: 'flare', mission: 'mission-tag', goal: 'goal', radar: 'radar' };

function paint(el: HTMLElement, s: MarkerSpec) {
  el.classList.add(CLASS[s.kind]);
  el.dataset.kind = s.kind;
  el.dir = 'auto';
  if (s.role) el.dataset.role = s.role;
  el.toggleAttribute('data-self', s.kind === 'self');
  el.toggleAttribute('data-alert', !!s.alert);
  el.replaceChildren();
  if (s.kind === 'self') el.append(document.createElement('i'));
  if (s.kind === 'mission') el.textContent = s.label ?? '';
  else if (s.label) {
    const b = document.createElement('b');
    b.textContent = s.label;
    el.append(b);
  }
}
