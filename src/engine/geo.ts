import type { ForbiddenZone, GameConfig, LatLng } from './types';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export type Rng = () => number;

/** Great-circle distance in metres. */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b, degrees clockwise from north (0–360). */
export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Point `distM` metres from `p` along `bearingDeg`. */
export function destination(p: LatLng, bearingDeg: number, distM: number): LatLng {
  const d = distM / R;
  const b = rad(bearingDeg);
  const lat1 = rad(p.lat);
  const lng1 = rad(p.lng);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 =
    lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lng: ((deg(lng2) + 540) % 360) - 180 };
}

/** Uniform random point in a disc, optionally in the ring starting at `minM`. */
export function randomInDisc(center: LatLng, maxM: number, rng: Rng, minM = 0): LatLng {
  const r = Math.sqrt(minM ** 2 + rng() * (maxM ** 2 - minM ** 2));
  return destination(center, rng() * 360, r);
}

/** Closed ring of [lng, lat] pairs approximating a circle. */
export function circleRing(center: LatLng, radiusM: number, steps = 72): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const p = destination(center, (i % steps) * (360 / steps), radiusM);
    ring.push([p.lng, p.lat]);
  }
  return ring;
}

export function pointInPolygon(p: LatLng, poly: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.lat > p.lat !== b.lat > p.lat && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) {
      inside = !inside;
    }
  }
  return inside;
}

/** Metres from `p` to the nearest edge of a polygon (negative inside), and the closest point on it. Flat-earth maths, fine at town scale. */
function nearestEdge(p: LatLng, poly: LatLng[]): { m: number; at: LatLng } {
  const ky = rad(1) * R;
  const kx = ky * Math.cos(rad(p.lat));
  let best = Infinity;
  let at = p;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = (poly[j].lng - p.lng) * kx;
    const ay = (poly[j].lat - p.lat) * ky;
    const dx = (poly[i].lng - poly[j].lng) * kx;
    const dy = (poly[i].lat - poly[j].lat) * ky;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best) {
      best = d;
      at = lerpPoint(poly[j], poly[i], t);
    }
  }
  return { m: pointInPolygon(p, poly) ? -best : best, at };
}

type Area = Pick<GameConfig, 'center' | 'radiusM' | 'outline'>;

const shrunk = new WeakMap<LatLng[], Map<number, LatLng[]>>();

/** An outline pulled in towards the centre. Where a dent would let the smaller copy poke out, it follows the original line. */
function outlineAt(a: Area, radiusM: number): LatLng[] {
  const full = a.outline!;
  const f = Math.round((radiusM / a.radiusM) * 1000) / 1000;
  if (f >= 1) return full;
  let sizes = shrunk.get(full);
  if (!sizes) shrunk.set(full, (sizes = new Map()));
  let ring = sizes.get(f);
  if (!ring) {
    ring = full.flatMap((p, i) => {
      const q = full[(i + 1) % full.length];
      const n = Math.max(1, Math.ceil(haversine(p, q) / 25));
      return Array.from({ length: n }, (_, k) => {
        const s = lerpPoint(a.center, lerpPoint(p, q, k / n), f);
        const edge = nearestEdge(s, full);
        return edge.m > 0 ? edge.at : s;
      });
    });
    if (sizes.size > 8) sizes.clear();
    sizes.set(f, ring);
  }
  return ring;
}

/** Metres past the boundary when it has shrunk to `radiusM`; negative while inside. */
export function pastBoundary(a: Area, radiusM: number, p: LatLng): number {
  return a.outline ? nearestEdge(p, outlineAt(a, radiusM)).m : haversine(p, a.center) - radiusM;
}

/** Closed ring of [lng, lat] pairs for drawing that boundary. */
export function boundaryRing(a: Area, radiusM: number): [number, number][] {
  if (!a.outline) return circleRing(a.center, radiusM, 120);
  const ring = outlineAt(a, radiusM);
  return [...ring, ring[0]].map((p) => [p.lng, p.lat]);
}

/** Random point at least `marginM` inside the boundary. */
export function randomInBoundary(a: Area, radiusM: number, marginM: number, rng: Rng): LatLng {
  if (!a.outline) return randomInDisc(a.center, Math.max(10, radiusM - marginM), rng);
  for (let i = 0; i < 60; i++) {
    const p = randomInDisc(a.center, radiusM, rng);
    if (pastBoundary(a, radiusM, p) <= -marginM) return p;
  }
  return a.center;
}

export function inZone(p: LatLng, z: ForbiddenZone): boolean {
  return z.kind === 'circle' ? haversine(p, z.center) <= z.radiusM : pointInPolygon(p, z.points);
}

/** Smallest circle-ish hull of a zone: used to steer around it. */
export function zoneCircle(z: ForbiddenZone): { center: LatLng; radiusM: number } {
  if (z.kind === 'circle') return z;
  const n = z.points.length || 1;
  const center = {
    lat: z.points.reduce((s, p) => s + p.lat, 0) / n,
    lng: z.points.reduce((s, p) => s + p.lng, 0) / n,
  };
  return { center, radiusM: Math.max(0, ...z.points.map((p) => haversine(center, p))) };
}

export function lerpPoint(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** Signed smallest angle from a to b in degrees (-180..180). */
export function angleDiff(a: number, b: number): number {
  return ((b - a + 540) % 360) - 180;
}
