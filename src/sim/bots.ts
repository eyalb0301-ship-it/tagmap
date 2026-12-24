/**
 * Bot brains. They decide from a PlayerView, exactly what a human in the same role would see,
 * plus the demo's simulated eyesight. No peeking at the full game state.
 */
import {
  bearing, destination, haversine, inZone, pastBoundary, randomInBoundary, randomInDisc, zoneCircle,
  type GameAction, type GameConfig, type LatLng, type Pin, type PlayerView, type Rng,
} from '@/engine';

export interface Decision {
  target: LatLng | null;
  run: boolean;
  action?: GameAction;
}

export class BotBrain {
  private goal: LatLng | null = null;
  private goalUntil = 0;
  private dodge = 1;
  private bravery = new Map<string, number>();
  private searched = new Map<string, number>();
  private seen: { at: LatLng; t: number } | null = null;
  private think = 0;

  constructor(private index: number, private rng: Rng) {}

  decide(v: PlayerView): Decision {
    const me = v.me;
    if (!me?.location) return { target: null, run: false };
    const d = me.role === 'hider' ? this.hide(v, me.location) : this.seek(v, me.location);
    return d;
  }

  private spot(v: PlayerView, near?: LatLng, maxM?: number): LatLng {
    const limit = v.boundary.nextRadiusM ?? v.boundary.radiusM;
    const margin = Math.min(30, limit * 0.12);
    for (let i = 0; i < 30; i++) {
      const p = near ? randomInDisc(near, maxM ?? 60, this.rng) : randomInBoundary(v.config, limit, margin, this.rng);
      if (pastBoundary(v.config, limit, p) <= -margin && !v.config.zones.some((z) => inZone(p, z))) return p;
    }
    return v.config.center;
  }

  private nearest(pins: Pin[], at: LatLng) {
    let best: { pin: Pin; d: number } | null = null;
    for (const pin of pins) {
      const d = haversine(pin, at);
      if (!best || d < best.d) best = { pin, d };
    }
    return best;
  }

  // ── hider ──
  private hide(v: PlayerView, at: LatLng): Decision {
    const me = v.me!;
    if (me.freeze?.phase === 'frozen') return { target: null, run: false };

    const threat = this.nearest(v.pins.filter((p) => p.role === 'seeker'), at);
    const action = this.hiderItem(v, at, threat?.d ?? Infinity);
    if (threat) this.seen = { at: { lat: threat.pin.lat, lng: threat.pin.lng }, t: v.now };

    // Someone is close, or was a moment ago: get away, curving back in before the boundary.
    const fear = this.seen && v.now - this.seen.t < 9000 ? haversine(this.seen.at, at) : Infinity;
    if (fear < 48) {
      // Already standing still and not nearly stepped on: stay low and hope they walk past.
      if (threat && me.location!.speed < 0.4 && fear > 16 && !me.exposed && !me.freeze) return { target: null, run: false, action };
      if (this.rng() < 0.04) this.dodge *= -1;
      const away = bearing(this.seen!.at, at);
      const radius = v.boundary.radiusM;
      let target = destination(at, away, 45);
      for (const turn of [0, 30, 55, 80, 110, 140]) {
        const p = destination(at, away + turn * this.dodge, 45);
        if (pastBoundary(v.config, radius, p) < -8 && !v.config.zones.some((z) => inZone(p, z))) {
          target = p;
          break;
        }
      }
      this.goal = null;
      return { target, run: me.stamina > 3 && (fear < 32 || me.freeze !== null), action };
    }

    if (me.outsideSince !== null || pastBoundary(v.config, v.boundary.radiusM, at) > -4) {
      return { target: v.config.center, run: false, action };
    }

    const m = v.mission;
    if (m) {
      if (!this.bravery.has(m.id)) this.bravery.set(m.id, this.rng());
      const left = (m.deadlineAt - v.now) / 1000;
      const walk = haversine(at, m.center) / 1.4;
      // Roughly half volunteer at once; the rest wait to see whether anyone else will.
      const goes = this.bravery.get(m.id)! < 0.5 || (m.status === 'pending' && left < walk + 20);
      if (goes) {
        const inside = haversine(at, m.center) < m.radiusM * 0.6;
        return { target: inside ? null : m.center, run: !inside && walk * 1.05 > left && me.stamina > 45, action };
      }
    }

    const drop = v.drops.map((d) => ({ d, m: haversine(d, at) })).sort((a, b) => a.m - b.m)[0];
    if (drop && drop.m < 80 && v.status === 'active' && v.powerups.length < 3) return { target: drop.d, run: false, action };

    if (!this.goal || v.now > this.goalUntil) {
      // Best of several spots, judged by distance from the last known seeker.
      const from = this.seen?.at ?? v.config.center;
      const options = Array.from({ length: 5 }, () => this.spot(v));
      this.goal = options.sort((a, b) => haversine(b, from) - haversine(a, from))[Math.floor(this.rng() * 2)];
      this.goalUntil = v.now + (30 + this.rng() * 50) * 1000;
    }
    const arrived = haversine(at, this.goal) < 4;
    return { target: arrived ? null : this.goal, run: v.status === 'head_start' && !arrived, action };
  }

  private hiderItem(v: PlayerView, at: LatLng, threatM: number): GameAction | undefined {
    if (v.status !== 'active' || v.now < this.think) return;
    const has = (t: string) => v.powerups.find((p) => p.type === t);
    const ward = !v.me!.wardActive && has('ward');
    const fake = threatM < 45 && has('fake_footprints');
    const look = threatM === Infinity && this.rng() < 0.02 && has('lookout');
    const flare = this.rng() < 0.01 && has('flare');
    const item = ward || fake || look || flare;
    if (!item) return;
    this.think = v.now + 4000;
    return {
      type: 'use_powerup', powerupId: item.id,
      ...(item.type === 'flare' ? { target: destination(at, this.rng() * 360, 120) } : {}),
    };
  }

  // ── seeker ──
  private seek(v: PlayerView, at: LatLng): Decision {
    if (v.status === 'head_start') return { target: null, run: false };
    const prey = this.nearest(v.pins.filter((p) => p.role === 'hider'), at);
    const a = v.abilities!;
    let action: GameAction | undefined;

    if (prey) {
      this.seen = { at: { lat: prey.pin.lat, lng: prey.pin.lng }, t: v.now };
      if (prey.d < 3.5) action = { type: 'catch', targetId: prey.pin.userId };
      else if (prey.d < v.config.freezeRangeM - 8 && v.now >= a.freezeReadyAt && this.rng() < 0.05) action = { type: 'freeze' };
    }
    if (!action && v.now >= this.think) {
      const boost = v.powerups.find((p) => p.type === 'reveal_boost');
      const flare = v.powerups.find((p) => p.type === 'flare');
      const circle = v.reveals.find((r) => haversine(r.center, at) < 145);
      if (boost) action = { type: 'use_powerup', powerupId: boost.id };
      else if (flare && circle && !prey) action = { type: 'use_powerup', powerupId: flare.id, target: circle.center };
      else if (v.now >= a.revealReadyAt && !prey && this.rng() < 0.03) action = { type: 'reveal' };
      if (action) this.think = v.now + 3000;
    }
    if (prey) return { target: prey.pin, run: true, action };

    // Lost sight a moment ago: check where they were.
    if (this.seen && v.now - this.seen.t < 6000 && haversine(this.seen.at, at) > 5) return { target: this.seen.at, run: true, action };

    // Fresh tracks beat an old circle.
    const track = v.footprints
      .filter((f) => v.now - f.createdAt < 15000 && haversine(f, at) < 70 && haversine(f, at) > 6)
      .sort((x, y) => y.createdAt - x.createdAt)[0];
    if (track) return { target: destination(track, track.heading, 10), run: haversine(track, at) > 25, action };

    if (v.mission?.status === 'holding' && (this.index % 2 === 0 || haversine(v.mission.center, at) < 120)) {
      return { target: v.mission.center, run: true, action };
    }

    const circles = v.reveals
      .filter((r) => (this.searched.get(r.id) ?? 0) < 4)
      .sort((x, y) => haversine(x.center, at) - haversine(y.center, at));
    // Spread the team over different circles.
    const circle = circles[this.index % Math.max(1, Math.min(2, circles.length))];
    if (circle) {
      if (!this.goal || haversine(this.goal, circle.center) > circle.radiusM || haversine(at, this.goal) < 6) {
        if (this.goal && haversine(at, this.goal) < 6) this.searched.set(circle.id, (this.searched.get(circle.id) ?? 0) + 1);
        this.goal = this.spot(v, circle.center, circle.radiusM * 0.8);
      }
      return { target: this.goal, run: haversine(at, circle.center) > circle.radiusM, action };
    }

    const drop = v.drops.find((d) => haversine(d, at) < 60);
    if (drop && v.powerups.length < 3) return { target: drop, run: false, action };

    if (!this.goal || haversine(at, this.goal) < 6 || v.now > this.goalUntil) {
      this.goal = this.spot(v);
      this.goalUntil = v.now + 60_000;
    }
    return { target: this.goal, run: false, action };
  }
}

/** Slide around a forbidden zone, or a dent in the boundary, instead of walking through it. */
export function steer(from: LatLng, to: LatLng, zones: PlayerView['config']['zones'], area?: { config: GameConfig; radiusM: number }): number {
  const direct = bearing(from, to);
  if (area?.config.outline) {
    const out = (p: LatLng) => pastBoundary(area.config, area.radiusM, p) > -1;
    if (!out(from) && !out(to) && out(destination(from, direct, 9))) {
      for (let turn = 15; turn <= 120; turn += 15) {
        for (const side of [1, -1]) if (!out(destination(from, direct + turn * side, 9))) return direct + turn * side;
      }
    }
  }
  for (const z of zones) {
    const ahead = destination(from, direct, 9);
    if (!inZone(ahead, z) || inZone(from, z)) continue;
    const { center } = zoneCircle(z);
    const side = ((direct - bearing(from, center) + 540) % 360) - 180 >= 0 ? 1 : -1;
    for (let turn = 20; turn <= 160; turn += 20) {
      if (!inZone(destination(from, direct + turn * side, 9), z)) return direct + turn * side;
    }
  }
  return direct;
}
