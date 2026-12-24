/** A whole round in the browser: engine + bots + a clock you can speed up. No network, no GPS. */
import {
  act, addPlayer, boundaryAt, createGame, DEFAULT_CENTER, defaultConfig, destination, failMission, finish, GameError, GANEI_TAL, pastBoundary, getPlayer,
  grantPowerup, haversine, activeMission, inZone, randomInDisc, reportPosition, spawnDrop, spawnMission, tick, viewFor,
  type Ctx, type ForbiddenZone, type GameAction, type GameState, type LatLng, type PlayerView, type PowerupType,
  type ReplaySample, type Rng, type Role,
} from '@/engine';
import { BotBrain, steer } from './bots';

export type DemoRole = Role | 'spectator';

export interface DemoOptions {
  role: DemoRole;
  nickname: string;
  hiders: number;
  seekers: number;
  durationS: number;
  headStartS: number;
  radiusM: number;
  center?: LatLng;
  missions: boolean;
  powerups: boolean;
  shrinking: boolean;
  zones?: ForbiddenZone[];
}

/** What suits each place: a whole village needs more players and more time than a circle around you. */
export const DEMO_SIZE = {
  village: { hiders: 6, seekers: 3, durationS: 480, headStartS: 40, shrinking: false },
  circle: { hiders: 4, seekers: 2, durationS: 300, headStartS: 20, shrinking: true },
};

export const DEFAULT_DEMO: DemoOptions = {
  role: 'hider', nickname: '', radiusM: 220, missions: true, powerups: true, ...DEMO_SIZE.village,
};

const BOT_NAMES = ['נועם', 'Maya', 'איתי', 'Leo', 'תמר', 'Zoe', 'עומר', 'Kai', 'יעל', 'Finn', 'רוני', 'Ava'];
const WALK = 1.6;
const RUN: Record<Role, number> = { hider: 3.5, seeker: 2.8 };
const HUMAN_RUN = 3.7;
const STEP_MS = 100;

interface Body {
  at: LatLng;
  speed: number;
  target: LatLng | null;
  run: boolean;
  brain: BotBrain | null;
}

export class DemoGame {
  state: GameState;
  now: number;
  /** null when spectating. */
  readonly humanId: string | null;
  god: boolean;
  input: { dx: number; dy: number; target: LatLng | null; sprint: boolean } = { dx: 0, dy: 0, target: null, sprint: false };
  replay: ReplaySample[] = [];
  private bodies = new Map<string, Body>();
  private carry = 0;
  private steps = 0;

  constructor(private opts: DemoOptions, private rng: Rng = Math.random, startAt = Date.now()) {
    this.now = startAt;
    const center = opts.center ?? DEFAULT_CENTER;
    const village = !opts.center;
    const config = {
      ...defaultConfig(center), presetName: 'demo', radiusM: opts.radiusM, ...(village ? GANEI_TAL : {}), headStartS: opts.headStartS, durationS: opts.durationS,
      missionsEnabled: opts.missions, powerupsEnabled: opts.powerups, shrinkingEnabled: opts.shrinking, shrinkIntervalS: 110,
      maxPlayers: 30, freezeRangeM: 45,
      zones: opts.zones ?? (village ? [] : [demoZone(center, opts.radiusM)]),
    };
    this.god = opts.role === 'spectator';
    this.humanId = opts.role === 'spectator' ? null : 'you';
    const names = [...BOT_NAMES];
    const roster: { id: string; nickname: string; role: Role; isBot: boolean }[] = [];
    if (opts.role !== 'spectator') roster.push({ id: 'you', nickname: opts.nickname, role: opts.role, isBot: false });
    for (const role of ['hider', 'seeker'] as const) {
      const n = (role === 'hider' ? opts.hiders : opts.seekers) - (opts.role === role ? 1 : 0);
      for (let i = 0; i < n; i++) roster.push({ id: `bot-${role}-${i}`, nickname: names.shift() ?? `Bot ${roster.length}`, role, isBot: true });
    }
    this.state = createGame({ code: 'DEMO', host: roster[0], config, mode: 'demo' }, this.ctx);
    for (const p of roster.slice(1)) addPlayer(this.state, p, this.ctx);
    for (const r of roster) Object.assign(getPlayer(this.state, r.id)!, { role: r.role, initialRole: r.role, isBot: r.isBot });
    this.begin();
  }

  private get ctx(): Ctx {
    return { now: this.now, rng: this.rng };
  }

  private begin() {
    this.replay = [];
    this.steps = 0;
    this.input.target = null;
    this.bodies.clear();
    this.state.players.forEach((p, i) => {
      this.bodies.set(p.id, {
        at: p.id === 'you' && p.role === 'hider' ? this.hidingStart() : randomInDisc(this.state.config.center, 14, this.rng), speed: 0, target: null, run: false,
        brain: p.isBot ? new BotBrain(i, this.rng) : null,
      });
    });
    act(this.state, this.state.hostId, { type: 'start' }, this.ctx);
    this.report();
    this.drain();
  }

  /** A person needs a moment to read the screen, so they do not start among the seekers the way bots do. */
  private hidingStart(): LatLng {
    const { center, radiusM, zones } = this.state.config;
    let p = center;
    for (let i = 0; i < 30; i++) {
      p = destination(center, this.rng() * 360, Math.min(90, radiusM * 0.4));
      if (!zones.some((z) => inZone(p, z))) break;
    }
    return p;
  }

  rematch() {
    act(this.state, this.state.hostId, { type: 'rematch' }, this.ctx);
    this.begin();
  }

  /** Advance by `ms` of simulated time in fixed steps, so results do not depend on frame rate. */
  advance(ms: number) {
    this.carry = Math.min(this.carry + ms, 4000);
    while (this.carry >= STEP_MS && this.state.status !== 'ended') {
      this.carry -= STEP_MS;
      this.now += STEP_MS;
      this.steps++;
      if (this.steps % 5 === 0) this.think();
      this.move(STEP_MS / 1000);
      if (this.steps % 2 === 0) {
        this.report();
        tick(this.state, this.ctx);
        this.drain();
      }
    }
  }

  private think() {
    for (const [id, b] of this.bodies) {
      if (!b.brain) continue;
      const d = b.brain.decide(viewFor(this.state, id, this.now));
      b.target = d.target;
      b.run = d.run;
      if (d.action) this.tryAct(id, d.action);
      if (this.state.status === 'ended') return;
    }
  }

  private move(dt: number) {
    const area = { config: this.state.config, radiusM: boundaryAt(this.state, this.now).radiusM };
    for (const [id, b] of this.bodies) {
      const p = getPlayer(this.state, id)!;
      const frozen = !!p.freeze && this.now >= p.freeze.warnUntil;
      const held = frozen || (p.role === 'seeker' && this.state.status === 'head_start');
      let heading: number | null = null;
      let reach = Infinity;
      let run = b.run;
      if (!b.brain) {
        const { dx, dy, target, sprint } = this.input;
        run = sprint && (p.role === 'seeker' || p.stamina > (b.speed > WALK + 0.5 ? 0 : 8));
        if (dx || dy) {
          heading = (Math.atan2(dx, dy) * 180) / Math.PI;
          this.input.target = null;
        } else if (target) {
          heading = bearingOr(b.at, target);
          reach = haversine(b.at, target);
          if (reach < 1) this.input.target = null;
        }
      } else if (b.target) {
        heading = steer(b.at, b.target, this.state.config.zones, area);
        reach = haversine(b.at, b.target);
      }
      const top = run ? (b.brain ? RUN[p.role] : HUMAN_RUN) : WALK;
      const want = held || heading === null || reach < 0.6 ? 0 : top;
      b.speed += (want - b.speed) * Math.min(1, dt * 5);
      if (want === 0 && b.speed < 0.1) b.speed = 0;
      if (heading !== null && b.speed > 0 && !held) b.at = destination(b.at, heading, Math.min(b.speed * dt, reach));
    }
  }

  private report() {
    for (const [id, b] of this.bodies) {
      reportPosition(this.state, id, { ...b.at, accuracy: 4, speed: b.speed, at: this.now }, this.ctx);
    }
  }

  private drain() {
    if (this.state.outbox.length) this.replay.push(...this.state.outbox.splice(0));
  }

  private tryAct(id: string, a: GameAction) {
    try {
      act(this.state, id, a, this.ctx);
      this.drain();
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
    }
  }

  /** Player input. Throws GameError when the rules say no, just like the server. */
  act(a: GameAction) {
    if (!this.humanId) return;
    act(this.state, this.humanId, a, this.ctx);
    this.drain();
  }

  view(): PlayerView {
    return viewFor(this.state, this.humanId, this.now, { god: this.god });
  }

  // ── test lab: jump straight to any mechanic ──
  private get here(): LatLng {
    return this.humanId ? this.bodies.get(this.humanId)!.at : this.state.config.center;
  }

  private nearby(m: number): LatLng {
    const { config } = this.state;
    const r = boundaryAt(this.state, this.now).radiusM;
    for (let i = 0; i < 40; i++) {
      const p = destination(this.here, this.rng() * 360, m);
      if (pastBoundary(config, r, p) < -12 && !config.zones.some((z) => inZone(p, z))) return p;
    }
    return config.center;
  }

  lab = {
    skipHeadStart: () => {
      if (this.state.status !== 'head_start') return;
      const skip = this.state.huntStartsAt! - this.now;
      this.state.huntStartsAt! -= skip;
      this.state.endsAt! -= skip;
    },
    mission: () => {
      if (this.state.status !== 'active') return;
      const m = activeMission(this.state);
      if (m) this.state.missions.splice(this.state.missions.indexOf(m), 1);
      spawnMission(this.state, this.ctx, this.nearby(35));
    },
    failMission: () => {
      if (this.state.status !== 'active') return;
      failMission(this.state, activeMission(this.state) ?? spawnMission(this.state, this.ctx), this.ctx);
      this.drain();
    },
    drop: () => {
      if (this.state.status === 'active') spawnDrop(this.state, this.ctx, this.nearby(25));
    },
    give: (type: PowerupType) => {
      const p = this.humanId && getPlayer(this.state, this.humanId);
      if (p) grantPowerup(this.state, p, type, this.ctx);
    },
    resetCooldowns: () => {
      this.state.revealReadyAt = this.state.freezeReadyAt = 0;
    },
    /** Put one opponent (or, for a spectator, one seeker) within sight. */
    bringBot: () => {
      const me = this.humanId ? getPlayer(this.state, this.humanId) : null;
      const bot = this.state.players.find((p) => p.isBot && (me ? p.role !== me.role : p.role === 'seeker'));
      if (!bot) return;
      this.bodies.get(bot.id)!.at = this.nearby(28);
      delete this.state.locations[bot.id];
    },
    freezeMe: () => {
      const me = this.humanId && getPlayer(this.state, this.humanId);
      const seeker = this.state.players.find((p) => p.isBot && p.role === 'seeker');
      if (!me || me.role !== 'hider' || !seeker || this.state.status !== 'active') return;
      this.bodies.get(seeker.id)!.at = this.nearby(35);
      delete this.state.locations[seeker.id];
      this.report();
      this.state.freezeReadyAt = 0;
      this.tryAct(seeker.id, { type: 'freeze' });
    },
    lastMinute: () => {
      if (this.state.status === 'active') this.state.endsAt = Math.min(this.state.endsAt!, this.now + 30_000);
    },
    endNow: () => {
      if (this.state.status !== 'ended') finish(this.state, this.ctx, null, 'host_ended');
      this.drain();
    },
  };
}

const bearingOr = (a: LatLng, b: LatLng) => steer(a, b, []);

/** One hatched area so the forbidden-zone warning can be tried too. */
function demoZone(center: LatLng, radiusM: number): ForbiddenZone {
  const c = destination(center, 60, radiusM * 0.55);
  return {
    id: 'demo-zone', label: '', kind: 'polygon',
    points: [20, 95, 170, 215, 300].map((b, i) => destination(c, b, radiusM * (0.15 + (i % 2) * 0.05))),
  };
}
