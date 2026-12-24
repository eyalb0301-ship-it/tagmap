import { haversine, lerpPoint } from './geo';
import type { PositionFix } from './types';

/**
 * Calms raw phone GPS: a scalar Kalman filter weighted by reported accuracy, plus spike rejection.
 * Good fixes pull hard, vague ones barely move the dot.
 */
const VAGUE_M = 30;
/** Nobody runs this fast. */
const MAX_MPS = 12;

export class GpsFilter {
  private last: PositionFix | null = null;
  private variance = 0;
  private rejected = 0;

  push(fix: PositionFix): PositionFix {
    const accuracy = Math.max(3, fix.accuracy);
    if (!this.last) return this.reset(fix, accuracy);
    const dt = Math.max(0.05, (fix.at - this.last.at) / 1000);
    if (dt > 30) return this.reset(fix, accuracy);

    // A vague fix after a good one says less than what we already know. If it stays vague, it is all there is.
    if (fix.accuracy > VAGUE_M && this.last.accuracy <= VAGUE_M && dt < 15) return this.last;

    const jump = haversine(this.last, fix);
    // Further than a sprinter plus the error margin could explain. Two in a row means we really did move.
    if ((jump > 11 * dt + accuracy + Math.sqrt(this.variance) || (fix.speed ?? 0) > MAX_MPS) && this.rejected < 2) {
      this.rejected++;
      return this.last;
    }
    if (this.rejected >= 2) return this.reset(fix, accuracy);
    this.rejected = 0;

    const drift = Math.max(1.2, fix.speed ?? 1.8);
    this.variance += dt * drift * drift;
    const k = this.variance / (this.variance + accuracy * accuracy);
    this.variance *= 1 - k;
    const p = lerpPoint(this.last, fix, k);
    this.last = { ...p, accuracy: fix.accuracy, speed: fix.speed, at: fix.at };
    return this.last;
  }

  private reset(fix: PositionFix, accuracy: number) {
    this.last = fix;
    this.variance = accuracy * accuracy;
    this.rejected = 0;
    return fix;
  }
}
