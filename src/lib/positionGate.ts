import { haversine, type PositionFix } from '@/engine';

/** Smaller shifts than this are GPS wobble. */
const MOVED_M = 3;
const WALKING_MPS = 0.5;
/** Fixes still sent after stopping, so the server's smoothed speed comes down to zero and nobody looks like they are running. */
const SETTLE = 4;
const HEARTBEAT_MS = 15_000;

/** Decides whether a position tells the server anything new. Movement always goes through; standing still goes quiet. */
export class PositionGate {
  private last: PositionFix | null = null;
  /** Where the player last came to rest. Measured from here, a slow walk adds up instead of looking like wobble. */
  private anchor: PositionFix | null = null;
  private sentAt = 0;
  private settle = SETTLE;

  private moving(fix: PositionFix) {
    return !this.anchor || (fix.speed ?? 0) > WALKING_MPS || haversine(this.anchor, fix) >= MOVED_M;
  }

  /** `force` lets every new fix through. */
  worth(fix: PositionFix | null, now: number, force = false): fix is PositionFix {
    // An old fix sent again would freeze a moving player in place.
    if (!fix || fix === this.last) return false;
    if (force) return true;
    // Accuracy feeds the rules for catching and for the boundary, so a real change in it counts too.
    const clearer = !!this.last && (fix.accuracy < this.last.accuracy * 0.6 || fix.accuracy > this.last.accuracy * 1.7);
    return this.moving(fix) || clearer || this.settle > 0 || now - this.sentAt >= HEARTBEAT_MS;
  }

  sent(fix: PositionFix, now: number) {
    if (this.moving(fix)) {
      this.settle = SETTLE;
      this.anchor = fix;
    } else this.settle = Math.max(0, this.settle - 1);
    this.last = fix;
    this.sentAt = now;
  }

  get still() {
    return this.settle === 0;
  }
}

/** 5 decimals is 1.1 m, finer than any phone can measure. */
export const compactFix = (f: PositionFix): PositionFix => ({
  lat: +f.lat.toFixed(5), lng: +f.lng.toFixed(5), accuracy: Math.round(f.accuracy), speed: f.speed === null ? null : +f.speed.toFixed(1), at: f.at,
});
