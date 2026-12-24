import type { PlayerView } from '@/engine';

/** Without the realtime channel nothing announces itself, so ask. */
const POLLING = { setup: 2000, head_start: 1800, active: 1800, ended: 4000 };
/** With it, changes arrive on their own. Asking now and then keeps the player shown as connected and the round clock moving. */
const SETUP_MS = 15_000;
const ENDED_MS = 30_000;
/** Often enough that others do not see the player as gone. */
const HIDDEN_MS = 20_000;

/** When it gets close, every moment counts. */
const CLOSE_MS = 1800;
/** About 4 m at a walk. */
const WALK_MS = 3000;
/** Stays under the 5 s the engine credits per step, so stamina and times come out the same. */
const STILL_MS = 4500;

/** Something is going on that this player acts on, or has to get out of, right now. */
function tense(v: PlayerView, now: number): boolean {
  const me = v.me;
  return !!me && (!!me.freeze || me.exposed || me.outsideSince !== null || me.zoneLabel !== null || v.penaltyUntil > now
    || v.flares.length > 0 || v.mission?.status === 'holding' || v.pins.some((p) => p.role !== me.role));
}

/** Shortest time between two positions sent. Running covers ground quickly; a walk does not. */
export const moveGap = (v: PlayerView | null, now: number, running: boolean) => (!v || running || v.me?.isRunning || tense(v, now) ? CLOSE_MS : WALK_MS);

/** How long the server may be left alone when nothing has announced itself. `live` = the realtime channel is up and will. `now` is the server's clock. */
export function nextSyncIn(v: PlayerView | null, now: number, o: { live: boolean; still: boolean; running: boolean; hidden: boolean }): number {
  if (o.hidden) return HIDDEN_MS;
  if (!v) return POLLING.setup;
  if (!o.live) return POLLING[v.status];
  if (v.status === 'setup') return SETUP_MS;
  if (v.status === 'ended') return ENDED_MS;
  const gap = moveGap(v, now, o.running);
  const base = o.still && !tense(v, now) ? STILL_MS : gap;
  // Be there when the clock runs out, instead of up to one interval late.
  const due = [v.huntStartsAt, v.endsAt].filter((t): t is number => t !== null && t > now).map((t) => t - now + 80);
  return Math.min(base, ...due);
}
