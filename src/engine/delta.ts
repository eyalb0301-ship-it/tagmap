/** Sends only what a client does not already hold. The rules and the outline rarely change; events only ever grow. */
import type { PlayerView } from './view';

export interface Have {
  key: string;
  event: number;
}
export type ViewDelta = Omit<PlayerView, 'config'> & { key: string; config?: PlayerView['config']; partial?: true };

function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
/** A change of round, status or role changes which old events may be seen, so each of those starts over. */
const keyOf = (v: PlayerView) => [v.round, v.status, v.me?.role, hash(JSON.stringify(v.config))].join('.');

const r6 = <P extends { lat: number; lng: number }>(p: P): P => ({ ...p, lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) });

export function toDelta(v: PlayerView, have?: Have | null): ViewDelta {
  const key = keyOf(v);
  const slim = { ...v, footprints: v.footprints.map(r6), pins: v.pins.map(r6), key };
  if (have?.key !== key) return slim;
  const { config: _, ...rest } = slim;
  return { ...rest, events: v.events.filter((e) => e.id > have.event), partial: true };
}

/** Null when the pieces do not fit together, which means: ask again for everything. */
export function fromDelta(d: ViewDelta, held: { view: PlayerView; key: string } | null): PlayerView | null {
  const { key, partial, config, ...rest } = d;
  if (!partial) return config ? { ...rest, config } : null;
  if (!held || held.key !== key) return null;
  const last = held.view.events.at(-1)?.id ?? 0;
  const fresh = rest.events.filter((e) => e.id > last);
  return { ...rest, config: held.view.config, events: fresh.length ? [...held.view.events, ...fresh].slice(-120) : held.view.events };
}
