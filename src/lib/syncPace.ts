import type { PlayerView } from '@/engine';

/** How often to ask the server when nothing has announced itself. `live` = the realtime channel is up and will. */
const POLLING = { setup: 2000, head_start: 1800, active: 1800, ended: 4000 };
/** Often enough that others do not see the player as gone. */
const HIDDEN_MS = 12_000;

/** Nothing on this player's screen can change without either their own movement or a realtime nudge. */
function calm(v: PlayerView, now: number): boolean {
  const me = v.me;
  if (!me || (v.status === 'active' && me.role !== 'hider')) return false;
  return !v.pins.length && !me.freeze && !me.exposed && me.outsideSince === null && me.zoneLabel === null && me.lookoutUntil <= now && v.penaltyUntil <= now
    && !v.flares.length && v.mission?.status !== 'holding';
}

/** `now` is the server's clock. */
export function nextSyncIn(v: PlayerView | null, now: number, o: { live: boolean; still: boolean; hidden: boolean }): number {
  if (o.hidden) return HIDDEN_MS;
  if (!v) return POLLING.setup;
  if (!o.live) return POLLING[v.status];
  if (v.status === 'setup') return 6000;
  if (v.status === 'ended') return 10_000;
  // Stays under the 5 s the engine credits per step, so stamina and times come out the same.
  const base = o.still && calm(v, now) ? 3600 : POLLING[v.status];
  // Be there when the clock runs out, instead of up to one interval late.
  const due = [v.huntStartsAt, v.endsAt].filter((t): t is number => t !== null && t > now).map((t) => t - now + 80);
  return Math.min(base, ...due);
}
