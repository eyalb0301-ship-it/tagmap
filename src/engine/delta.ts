/** Sends only what a client does not already hold. The rules and the outline rarely change; events only ever grow. */
import { CHAT_KEEP } from './chat';
import type { PlayerView } from './view';

export interface Have {
  key: string;
  event: number;
  chat?: number;
}
export type ViewDelta = Omit<PlayerView, 'config'> & { key: string; config?: PlayerView['config']; partial?: true };

function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
/**
 * A change of round, status or role changes which old events may be seen, and a player who leaves may take their messages along,
 * so each of those starts over.
 */
const keyOf = (v: PlayerView) => [v.round, v.status, v.me?.role, hash(JSON.stringify(v.config) + v.players.map((p) => p.id))].join('.');

const r6 = <P extends { lat: number; lng: number }>(p: P): P => ({ ...p, lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) });

export function toDelta(v: PlayerView, have?: Have | null): ViewDelta {
  const key = keyOf(v);
  const slim = { ...v, footprints: v.footprints.map(r6), pins: v.pins.map(r6), key };
  if (have?.key !== key) return slim;
  const { config: _, ...rest } = slim;
  return { ...rest, events: v.events.filter((e) => e.id > have.event), chat: v.chat.filter((m) => m.id > (have.chat ?? 0)), partial: true };
}

/** The same array when nothing is new, so nothing draws again. */
function grow<E extends { id: number }>(old: E[], more: E[], keep: number): E[] {
  const last = old.at(-1)?.id ?? 0;
  const fresh = more.filter((e) => e.id > last);
  return fresh.length ? [...old, ...fresh].slice(-keep) : old;
}

export const haveOf = (h: { view: PlayerView; key: string }): Have => ({ key: h.key, event: h.view.events.at(-1)?.id ?? 0, chat: h.view.chat.at(-1)?.id ?? 0 });

/** Null when the pieces do not fit together, which means: ask again for everything. */
export function fromDelta(d: ViewDelta, held: { view: PlayerView; key: string } | null): PlayerView | null {
  const { key, partial, config, ...rest } = d;
  if (!partial) return config ? { ...rest, config } : null;
  if (!held || held.key !== key) return null;
  return { ...rest, config: held.view.config, events: grow(held.view.events, rest.events, 120), chat: grow(held.view.chat, rest.chat, CHAT_KEEP) };
}
