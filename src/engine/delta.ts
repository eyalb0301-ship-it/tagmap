/**
 * Sends only what a client does not already hold. The view travels in a few parts, each with a fingerprint: a part that has not
 * changed is left out. Events, chat and footprints only ever grow, so of those only the new ones go.
 */
import { CHAT_KEEP } from './chat';
import type { PlayerView, ViewFootprint, ViewMe, ViewPlayer } from './view';

export interface Have {
  key: string;
  /** Fingerprints of the parts held, as the server gave them. */
  sig?: string;
  event: number;
  chat?: number;
  /** When the newest footprint held was made. */
  print?: number;
}
export interface Held {
  view: PlayerView;
  key: string;
  sig: string;
}

const META = [
  'id', 'code', 'mode', 'status', 'round', 'startedAt', 'huntStartsAt', 'endsAt', 'endedAt', 'winner', 'endReason', 'hidersLeft', 'boundary', 'abilities',
  'penaltyUntil', 'summary',
] as const satisfies (keyof PlayerView)[];
const MARKS = ['reveals', 'mission', 'flares', 'powerups'] as const satisfies (keyof PlayerView)[];

type WireMe = Omit<ViewMe, Exclude<keyof ViewPlayer, 'id'>>;
/** Names and roles are in the list of players already. */
type WirePin = Pick<PlayerView['pins'][number], 'userId' | 'lat' | 'lng' | 'accuracy' | 'reason'>;
type WirePrint = [id: string, lat: number, lng: number, heading: number, createdAt: number, lifeS: number, decoy?: 1];
interface Parts {
  meta: Pick<PlayerView, (typeof META)[number]>;
  players: ViewPlayer[];
  me: WireMe | null;
  pins: WirePin[];
  marks: Pick<PlayerView, (typeof MARKS)[number]>;
  drops: PlayerView['drops'];
}
const PARTS = ['meta', 'players', 'me', 'pins', 'marks', 'drops'] as const satisfies (keyof Parts)[];

export type ViewDelta = Partial<Parts> & {
  key: string;
  sig: string;
  now: number;
  config?: PlayerView['config'];
  events?: PlayerView['events'];
  chat?: PlayerView['chat'];
  prints?: WirePrint[];
  partial?: true;
};

function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const pick = <T, K extends keyof T>(o: T, keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;
/** 5 decimals is 1.1 m, finer than any phone can measure. */
const r5 = (n: number) => +n.toFixed(5);
/** Servers' clocks differ a little, so a footprint may be dated just before one that was sent earlier. */
const OVERLAP_MS = 3000;

/**
 * A change of round or status, or anyone changing sides, changes which old events and footprints may be seen, and a player who
 * leaves may take their messages along. So each of those starts over.
 */
const keyOf = (v: PlayerView) => [v.round, v.status, v.me?.role, hash(JSON.stringify(v.config) + v.players.map((p) => p.id + p.role))].join('.');

function partsOf(v: PlayerView): Parts {
  const running = v.status === 'head_start' || v.status === 'active';
  let me: WireMe | null = null;
  if (v.me) {
    const { nickname: _n, role: _r, isCaught: _c, isHost: _h, isBot: _b, away: _a, walkedM: _w, ...rest } = v.me;
    const l = rest.location;
    me = {
      ...rest,
      stamina: Math.round(rest.stamina),
      location: l && { lat: r5(l.lat), lng: r5(l.lng), accuracy: Math.round(l.accuracy), speed: Math.round(l.speed), heading: l.heading === null ? null : Math.round(l.heading) },
      // These tick all the time and are shown only once the round is over.
      stats: { ...rest.stats, distanceM: Math.round(rest.stats.distanceM), ...(running ? { timeHiderS: 0, timeSeekerS: 0 } : {}) },
    };
  }
  return {
    meta: pick(v, META),
    players: v.players,
    me,
    pins: v.pins.map((p) => ({ userId: p.userId, lat: r5(p.lat), lng: r5(p.lng), accuracy: Math.round(p.accuracy), reason: p.reason })),
    marks: pick(v, MARKS),
    drops: v.drops.map((d) => ({ id: d.id, lat: r5(d.lat), lng: r5(d.lng) })),
  };
}

export function toDelta(v: PlayerView, have?: Have | null): ViewDelta {
  const key = keyOf(v);
  const parts = partsOf(v);
  const sigs = PARTS.map((k) => hash(JSON.stringify(parts[k])));
  const partial = have?.key === key && !!have.sig;
  const known = partial ? have.sig!.split('.') : [];
  const since = partial ? (have.print ?? 0) - OVERLAP_MS : 0;
  const events = partial ? v.events.filter((e) => e.id > have.event) : v.events;
  const chat = partial ? v.chat.filter((m) => m.id > (have.chat ?? 0)) : v.chat;
  const prints = v.footprints.filter((f) => f.createdAt > since).map((f) => {
    const p: WirePrint = [f.id.slice(0, 8), r5(f.lat), r5(f.lng), Math.round(f.heading), f.createdAt, Math.round((f.expiresAt - f.createdAt) / 1000)];
    if (f.decoy) p.push(1);
    return p;
  });
  return {
    key, sig: sigs.join('.'), now: v.now, ...(partial ? { partial: true } : { config: v.config }),
    ...Object.fromEntries(PARTS.filter((_, i) => sigs[i] !== known[i]).map((k) => [k, parts[k]])),
    ...(events.length ? { events } : {}), ...(chat.length ? { chat } : {}), ...(prints.length ? { prints } : {}),
  };
}

/** The same array when nothing is new, so nothing draws again. */
function grow<E extends { id: number }>(old: E[], more: E[], keep: number): E[] {
  const last = old.at(-1)?.id ?? 0;
  const fresh = more.filter((e) => e.id > last);
  return fresh.length ? [...old, ...fresh].slice(-keep) : old;
}

function walk(old: ViewFootprint[], more: WirePrint[], now: number): ViewFootprint[] {
  const seen = new Set(old.map((f) => f.id));
  const fresh = more.filter((p) => !seen.has(p[0])).map(([id, lat, lng, heading, createdAt, lifeS, decoy]): ViewFootprint => ({
    id, lat, lng, heading, createdAt, expiresAt: createdAt + lifeS * 1000, ...(decoy ? { decoy: true as const } : {}),
  }));
  const kept = old.filter((f) => f.expiresAt > now);
  return fresh.length || kept.length !== old.length ? [...kept, ...fresh] : old;
}

export const haveOf = (h: Held): Have => ({
  key: h.key, sig: h.sig, event: h.view.events.at(-1)?.id ?? 0, chat: h.view.chat.at(-1)?.id ?? 0,
  print: h.view.footprints.reduce((n, f) => Math.max(n, f.createdAt), 0),
});

/** Null when the pieces do not fit together, which means: ask again for everything. Whatever did not change keeps its identity. */
export function fromDelta(d: ViewDelta, held: Held | null): PlayerView | null {
  const old = d.partial ? held?.view : undefined;
  if (d.partial ? !held || held.key !== d.key : !d.config || PARTS.some((k) => d[k] === undefined)) return null;
  const players = d.players ?? old!.players;
  const one = (id: string) => players.find((p) => p.id === id);
  let me = old?.me ?? null;
  if (d.me !== undefined || d.players) {
    const rest = d.me !== undefined ? d.me : me;
    const p = rest && one(rest.id);
    // Order matters: `me` may still carry an older copy of the player.
    me = rest && p ? { ...rest, ...p, walkedM: p.walkedM } : null;
  }
  return {
    ...(old ? pick(old, META) : {}), ...d.meta, ...(old ? pick(old, MARKS) : {}), ...d.marks,
    now: d.now, config: d.config ?? old!.config, players, me,
    pins: d.pins
      ? d.pins.map((p) => ({ ...p, nickname: one(p.userId)?.nickname ?? '', role: one(p.userId)?.role ?? 'hider' }))
      : old!.pins,
    drops: d.drops ?? old!.drops,
    footprints: walk(old?.footprints ?? [], d.prints ?? [], d.now),
    events: grow(old?.events ?? [], d.events ?? [], 120),
    chat: grow(old?.chat ?? [], d.chat ?? [], CHAT_KEEP),
  } as PlayerView;
}

/** True when only the clock moved on, so there is nothing to draw. Footprints fade with time, so with those there is. */
export const sameView = (a: PlayerView, b: PlayerView) =>
  !b.footprints.length && (Object.keys(b) as (keyof PlayerView)[]).every((k) => k === 'now' || a[k] === b[k]);
