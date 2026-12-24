/**
 * TagMap rules. Pure TypeScript: no timers, no I/O, no DOM.
 *
 * Functions mutate the GameState they are given (callers clone if they need to) and take time and
 * randomness through `Ctx`, so the server, the browser demo and the tests all run the same rules.
 */
import { announce, author, chatTimes, chatWait, cleanChat, forgetChat, post } from './chat';
import { POWERUP_ROLES, powerupsForRole, tuningFor } from './config';
import { angleDiff, bearing, destination, haversine, inZone, lerpPoint, pastBoundary, randomInBoundary, randomInDisc, zoneCircle, type Rng } from './geo';
import { secureRng, uuid } from './ids';
import {
  GameError,
  type EndReason,
  type GameAction,
  type GameConfig,
  type GameEvent,
  type GameMode,
  type GameState,
  type LatLng,
  type Mission,
  type Player,
  type PositionFix,
  type PowerupType,
  type ReplaySample,
  type Role,
} from './types';

export interface Ctx {
  /** Milliseconds. Wall clock on the server, simulated clock in the demo. */
  now: number;
  rng: Rng;
}

export const liveCtx = (): Ctx => ({ now: Date.now(), rng: secureRng });

const SHRINK_FACTOR = 0.8;
const SHRINK_FLOOR = 0.35;
const SHRINK_MOVE_S = 30;
const MAX_EVENTS = 250;
/** Faster than any runner: a GPS jump or a car, never counted as distance. */
const MAX_HUMAN_MPS = 11;

// ───────────────────────── creation & membership ─────────────────────────

export function createGame(
  o: { id?: string; code: string; host: { id: string; nickname: string; role?: Role }; config: GameConfig; mode?: GameMode },
  ctx: Ctx,
): GameState {
  const state: GameState = {
    id: o.id ?? uuid(),
    code: o.code,
    mode: o.mode ?? 'live',
    hostId: o.host.id,
    status: 'setup',
    round: 1,
    config: o.config,
    createdAt: ctx.now,
    ...freshRound(),
    players: [],
    locations: {},
    lastTickAt: ctx.now,
    events: [],
    nextEventId: 1,
    outbox: [],
  };
  addPlayer(state, o.host, ctx);
  return state;
}

function freshRound() {
  return {
    startedAt: null, huntStartsAt: null, endsAt: null, endedAt: null, winner: null, endReason: null,
    reveals: [], footprints: [], missions: [], drops: [], powerups: [], flares: [], decoys: [],
    revealReadyAt: 0, freezeReadyAt: 0, revealBoosts: 0, penaltyUntil: 0, nextMissionAt: 0, nextDropAt: 0, shrinkStage: 0,
    roster: [], summary: null,
  };
}

const freshStats = () => ({ distanceM: 0, timeHiderS: 0, timeSeekerS: 0, catches: 0, missions: 0, powerupsUsed: 0, drops: 0 });

function freshPlayerRound() {
  return {
    isCaught: false, caughtAt: null, caughtBy: null, stamina: 100, isRunning: false, wardActive: false, freeze: null,
    exposedUntil: 0, outsideSince: null, zoneId: null, lastPrintAt: null, lastSampleAt: 0,
    catchBlockedUntil: 0, lowStaminaWarned: false, stats: freshStats(), activeAt: undefined, gone: false, goneToldAt: undefined,
  };
}

/** Seekers in every round, whoever they are. With two players there is only room for one. */
export const minSeekers = (n: number) => Math.max(1, Math.min(2, n - 1));
export const suggestedSeekers = (n: number) => Math.max(minSeekers(n), Math.round(n / 4));

/** Nobody chose, or too few did: the missing seekers are drawn at random. Only for this round, the next one draws again. */
export function drawSeekers(s: GameState, ctx: Ctx) {
  const open = s.players.filter((p) => p.role === 'hider');
  for (let missing = minSeekers(s.players.length) - (s.players.length - open.length); missing > 0 && open.length > 1; missing--) {
    const [p] = open.splice(Math.floor(ctx.rng() * open.length), 1);
    Object.assign(p, { role: 'seeker', initialRole: 'seeker', drawn: true });
  }
}

export function addPlayer(
  s: GameState,
  p: { id: string; nickname: string; role?: Role; isBot?: boolean },
  ctx: Ctx,
): Player {
  const existing = getPlayer(s, p.id);
  if (existing) {
    existing.nickname = p.nickname;
    existing.lastSeenAt = ctx.now;
    return existing;
  }
  if (s.status !== 'setup') throw new GameError('already_started');
  if (s.players.length >= s.config.maxPlayers) throw new GameError('lobby_full');
  const role = p.role ?? 'hider';
  const player: Player = {
    id: p.id, nickname: p.nickname, role, initialRole: role, isBot: p.isBot ?? false,
    joinedAt: ctx.now, lastSeenAt: ctx.now, ...freshPlayerRound(),
  };
  s.players.push(player);
  // The host's own arrival is no news.
  if (s.players.length > 1) announce(s, ctx.now, { what: 'joined', name: p.nickname });
  return player;
}

/** The longest-standing player who is connected right now, or else whoever was seen last. */
function nextHost(s: GameState, now: number): Player | undefined {
  const people = s.players.filter((x) => !x.isBot);
  return people.find((x) => now - x.lastSeenAt < 30_000) ?? people.sort((a, b) => b.lastSeenAt - a.lastSeenAt)[0] ?? s.players[0];
}

export function removePlayer(s: GameState, userId: string, ctx: Ctx) {
  const p = getPlayer(s, userId);
  if (!p) return;
  s.players = s.players.filter((x) => x.id !== userId);
  // Leaving stops location processing at once: no trace of the player's position stays behind.
  delete s.locations[userId];
  s.footprints = s.footprints.filter((f) => f.userId !== userId);
  s.reveals = s.reveals.filter((r) => r.targetUserId !== userId);
  s.decoys = s.decoys.filter((d) => d.userId !== userId);
  s.powerups = s.powerups.filter((u) => u.userId !== userId);
  announce(s, ctx.now, { what: 'left', name: p.nickname });
  if (s.hostId === userId) {
    const next = nextHost(s, ctx.now);
    s.hostId = next?.id ?? '';
    if (next) announce(s, ctx.now, { what: 'host', name: next.nickname });
  }
  if (isRunning(s)) {
    emit(s, ctx, 'player_left', 'all', { name: p.nickname });
    checkWin(s, ctx, 'no_hiders');
  }
}

/** Account deletion: leave, and take the name out of everything this lobby still remembers. */
export function forgetPlayer(s: GameState, userId: string, ctx: Ctx) {
  const name = getPlayer(s, userId)?.nickname;
  removePlayer(s, userId, ctx);
  s.roster = s.roster.filter((p) => p.id !== userId);
  s.summary = s.summary?.filter((p) => p.id !== userId) ?? null;
  s.outbox = s.outbox.filter((x) => x.userId !== userId);
  forgetChat(s, userId, name);
  for (const e of s.events) {
    if (e.data.userId === userId || e.data.name === name) e.data = { ...e.data, userId: undefined, name: '—' };
    if (e.data.targetId === userId) e.data = { ...e.data, targetId: undefined, target: '—' };
  }
}

export const getPlayer = (s: GameState, id: string) => s.players.find((p) => p.id === id);
export const isFreeHider = (p: Player) => p.role === 'hider' && !p.isCaught;
export const freeHiders = (s: GameState) => s.players.filter(isFreeHider);
export const seekers = (s: GameState) => s.players.filter((p) => p.role === 'seeker');
const isRunning = (s: GameState) => s.status === 'head_start' || s.status === 'active';

function emit(s: GameState, ctx: Ctx, type: GameEvent['type'], audience: GameEvent['audience'], data: GameEvent['data'] = {}) {
  s.events.push({ id: s.nextEventId++, at: ctx.now, type, audience, data });
  if (s.events.length > MAX_EVENTS) {
    // Drop the oldest private chatter first; the catch timeline has to survive to the summary.
    const i = s.events.findIndex((e) => e.audience !== 'all');
    s.events.splice(i >= 0 ? i : 0, 1);
  }
}

function sample(s: GameState, ctx: Ctx, p: Player, event: ReplaySample['event'], at?: LatLng, radiusM?: number) {
  const loc = at ?? s.locations[p.id];
  if (loc) s.outbox.push({ userId: p.id, lat: loc.lat, lng: loc.lng, role: p.role, event, radiusM, at: ctx.now });
}

// ───────────────────────── boundary ─────────────────────────

const stageFactor = (stage: number) => Math.max(SHRINK_FLOOR, SHRINK_FACTOR ** stage);

/** Boundary radius right now, plus where and when it goes next. */
export function boundaryAt(s: { config: Pick<GameState['config'], 'radiusM' | 'shrinkingEnabled' | 'shrinkIntervalS'>; huntStartsAt: number | null }, now: number): { radiusM: number; nextRadiusM: number | null; nextShrinkAt: number | null } {
  const { radiusM, shrinkingEnabled, shrinkIntervalS } = s.config;
  if (!shrinkingEnabled || !s.huntStartsAt || now < s.huntStartsAt) {
    const pending = shrinkingEnabled && s.huntStartsAt;
    return {
      radiusM,
      nextRadiusM: pending ? radiusM * stageFactor(1) : null,
      nextShrinkAt: pending ? s.huntStartsAt! + shrinkIntervalS * 1000 : null,
    };
  }
  const elapsed = (now - s.huntStartsAt) / 1000;
  const stage = Math.floor(elapsed / shrinkIntervalS);
  const move = Math.min(SHRINK_MOVE_S, shrinkIntervalS / 3);
  const t = stage === 0 ? 1 : Math.min(1, (elapsed - stage * shrinkIntervalS) / move);
  const from = stageFactor(Math.max(0, stage - 1));
  const to = stageFactor(stage);
  const next = stageFactor(stage + 1);
  return {
    radiusM: radiusM * (from + (to - from) * t),
    nextRadiusM: next < to ? radiusM * next : null,
    nextShrinkAt: next < to ? s.huntStartsAt + (stage + 1) * shrinkIntervalS * 1000 : null,
  };
}

/** Random spot inside the boundary (as it will be after the next shrink) and clear of forbidden zones. */
function openSpot(s: GameState, ctx: Ctx, marginM: number): LatLng {
  const b = boundaryAt(s, ctx.now);
  const max = b.nextRadiusM ?? b.radiusM;
  let p = s.config.center;
  for (let i = 0; i < 40; i++) {
    p = randomInBoundary(s.config, max, marginM, ctx.rng);
    const clear = s.config.zones.every((z) => {
      const c = zoneCircle(z);
      return !inZone(p, z) && haversine(p, c.center) > c.radiusM + marginM / 2;
    });
    if (clear) return p;
  }
  // Heavily zoned map: settle for any point that is not itself forbidden.
  for (let i = 0; i < 40; i++) {
    p = randomInBoundary(s.config, max, marginM, ctx.rng);
    if (!s.config.zones.some((z) => inZone(p, z))) return p;
  }
  return p;
}

// ───────────────────────── positions ─────────────────────────

/** An open game reports every few seconds, even from someone standing still. Two or three missed reports in a row are no accident. */
export const GONE_AFTER_MS = 12_000;
/** Poor reception comes and goes. The seekers hear about each hider once a minute at most. */
const GONE_AGAIN_MS = 60_000;

/** The player's phone was heard from. `hidden`: the screen is off or another app is in front, so nobody is really there. */
export function markSeen(s: GameState, userId: string, hidden: boolean, ctx: Ctx) {
  const p = getPlayer(s, userId);
  if (!p) return;
  p.lastSeenAt = ctx.now;
  if (hidden) return;
  p.activeAt = ctx.now;
  if (!p.gone) return;
  p.gone = false;
  if (s.status !== 'active' || !isFreeHider(p)) return;
  emit(s, ctx, 'hider_back', 'seeker', { userId: p.id, name: p.nickname });
  emit(s, ctx, 'was_gone', [p.id]);
}

/** Tells the seekers about hiders who went silent during the hunt. Never where they are, only that they stopped reporting. */
export function noteGone(s: GameState, ctx: Ctx) {
  if (s.status !== 'active') return;
  for (const p of freeHiders(s)) {
    if (p.gone || p.isBot || ctx.now - (p.activeAt ?? p.lastSeenAt) < GONE_AFTER_MS || ctx.now - (p.goneToldAt ?? -Infinity) < GONE_AGAIN_MS) continue;
    p.gone = true;
    p.goneToldAt = ctx.now;
    emit(s, ctx, 'hider_gone', 'seeker', { userId: p.id, name: p.nickname });
  }
}

/** Record a GPS fix. Speed and distance are worked out here, never taken on trust from the client. */
/** How far a position may drift with nobody moving. A phone that measures a walking speed itself is believed sooner. */
function wobble(fix: PositionFix): number {
  // Too vague to count steps by. The stretch is measured once the signal is back.
  if (fix.accuracy > 30) return Infinity;
  if (fix.speed !== null && fix.speed >= 0.6) return 3;
  return Math.max(fix.speed === null ? 6 : 8, fix.accuracy);
}

export function reportPosition(s: GameState, userId: string, fix: PositionFix, ctx: Ctx) {
  const p = getPlayer(s, userId);
  if (!p) throw new GameError('not_member');
  p.lastSeenAt = ctx.now;
  if (!isRunning(s)) return;
  const prev = s.locations[userId];
  let speed = 0;
  let heading = prev?.heading ?? null;
  let from: LatLng = { lat: fix.lat, lng: fix.lng };
  if (prev) {
    const dt = (ctx.now - prev.at) / 1000;
    if (dt <= 0) return;
    const d = haversine(prev, fix);
    const derived = d / dt;
    const raw = fix.speed ?? derived;
    // A jump no person can make: keep the point, but do not let it look like sprinting.
    const plausible = derived <= MAX_HUMAN_MPS && raw <= MAX_HUMAN_MPS;
    const k = 1 - Math.exp(-dt / 2);
    speed = plausible ? prev.speed + (raw - prev.speed) * k : prev.speed * (1 - k);
    // Distance is counted in stretches from the last counted point, so wandering around one spot adds up to nothing.
    // After a jump the count starts again from the new place.
    if (plausible) {
      const start = prev.from ?? prev;
      const stretch = haversine(start, fix);
      if (stretch >= wobble(fix)) p.stats.distanceM += stretch;
      else from = { lat: start.lat, lng: start.lng };
    }
    if (d > 1.2 || (d > 0.2 && s.mode === 'demo')) heading = bearing(prev, fix);
  }
  s.locations[userId] = { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, speed, heading, at: ctx.now, from };
}

// ───────────────────────── tick ─────────────────────────

/** Move the world forward to ctx.now. Safe to call as often or as rarely as you like. */
export function tick(s: GameState, ctx: Ctx) {
  const dt = Math.min(5, Math.max(0, (ctx.now - s.lastTickAt) / 1000));
  s.lastTickAt = ctx.now;
  if (!isRunning(s)) return;
  const t = tuningFor(s.mode);

  if (s.status === 'head_start') {
    for (const p of s.players) recordMovement(s, p, ctx);
    if (ctx.now < s.huntStartsAt!) return;
    s.status = 'active';
    s.nextMissionAt = ctx.now + t.missionFirstS * 1000;
    s.nextDropAt = ctx.now + t.dropIntervalS * 1000;
    if (s.config.powerupsEnabled) for (let i = 0; i < 3 * dropScale(s); i++) spawnDrop(s, ctx);
    emit(s, ctx, 'hunt_started', 'all');
  }

  if (ctx.now >= s.endsAt!) return finish(s, ctx, 'hider', 'time');

  for (const p of s.players) {
    if (p.role === 'hider') p.stats.timeHiderS += dt;
    else p.stats.timeSeekerS += dt;
    recordMovement(s, p, ctx);
    tickBoundary(s, p, ctx);
    if (isFreeHider(p)) {
      tickStamina(s, p, dt, ctx);
      tickFreeze(s, p, ctx);
    }
    tickPickup(s, p, ctx);
  }
  tickDecoys(s, ctx);
  tickMissions(s, ctx);
  if (s.config.powerupsEnabled && ctx.now >= s.nextDropAt) {
    if (s.drops.length < t.dropMax * dropScale(s)) spawnDrop(s, ctx);
    s.nextDropAt = ctx.now + t.dropIntervalS * 1000;
  }
  if (s.penaltyUntil && ctx.now >= s.penaltyUntil) {
    s.penaltyUntil = 0;
    emit(s, ctx, 'penalty_over', 'all');
  }
  const b = boundaryAt(s, ctx.now);
  if (b.nextShrinkAt && b.nextShrinkAt - ctx.now <= 30_000) {
    const stage = Math.round((b.nextShrinkAt - s.huntStartsAt!) / (s.config.shrinkIntervalS * 1000));
    if (stage > s.shrinkStage) {
      s.shrinkStage = stage;
      emit(s, ctx, 'shrink_warning', 'all');
    }
  }
  s.drops = s.drops.filter((d) => pastBoundary(s.config, b.radiusM, d) <= 0);
  s.reveals = s.reveals.filter((r) => r.expiresAt > ctx.now);
  s.footprints = s.footprints.filter((f) => f.expiresAt > ctx.now);
  s.flares = s.flares.filter((f) => f.expiresAt > ctx.now);
}

function recordMovement(s: GameState, p: Player, ctx: Ctx) {
  if (s.locations[p.id] && ctx.now - p.lastSampleAt >= tuningFor(s.mode).replaySampleS * 1000) {
    p.lastSampleAt = ctx.now;
    sample(s, ctx, p, null);
  }
}

function tickBoundary(s: GameState, p: Player, ctx: Ctx) {
  const loc = s.locations[p.id];
  if (!loc) return;
  // Benefit of the doubt: only count as outside once the accuracy circle clears the line too.
  const over = pastBoundary(s.config, boundaryAt(s, ctx.now).radiusM, loc);
  if (over > Math.min(loc.accuracy, 25)) {
    if (p.outsideSince === null) {
      p.outsideSince = ctx.now;
      emit(s, ctx, 'outside', [p.id]);
    } else if (isFreeHider(p) && p.exposedUntil < ctx.now && isOutsideExposed(s, p, ctx.now)) {
      p.exposedUntil = ctx.now + 15_000;
      emit(s, ctx, 'outside_exposed', [p.id]);
    }
  } else p.outsideSince = null;

  const zone = s.config.zones.find((z) => inZone(loc, z)) ?? null;
  if (zone && p.zoneId !== zone.id) emit(s, ctx, 'zone_entered', [p.id], { label: zone.label });
  p.zoneId = zone?.id ?? null;
}

const isOutsideExposed = (s: GameState, p: Player, now: number) =>
  p.outsideSince !== null && now - p.outsideSince >= tuningFor(s.mode).outsideGraceS * 1000;

function tickStamina(s: GameState, p: Player, dt: number, ctx: Ctx) {
  const t = tuningFor(s.mode);
  const loc = s.locations[p.id];
  const speed = loc && ctx.now - loc.at < 8000 ? loc.speed : 0;
  p.isRunning = p.isRunning ? speed > t.runStopMps : speed > t.runStartMps;
  if (!p.isRunning) {
    p.stamina = Math.min(100, p.stamina + t.staminaRegenPerS * dt);
    p.lastPrintAt = null;
    if (p.stamina > t.lowStamina + 20) p.lowStaminaWarned = false;
    return;
  }
  p.stamina = Math.max(0, p.stamina - t.staminaDrainPerS * dt);
  if (p.stamina < t.lowStamina && !p.lowStaminaWarned) {
    p.lowStaminaWarned = true;
    emit(s, ctx, 'low_stamina', [p.id]);
  }
  // Running on empty leaves a trail three times as dense.
  const spacing = p.stamina > 0 ? t.footprintSpacingM : t.footprintSpacingM / 3;
  if (!p.lastPrintAt) {
    addFootprint(s, p.id, loc!, loc!.heading ?? 0, false, ctx);
    p.lastPrintAt = { lat: loc!.lat, lng: loc!.lng };
    return;
  }
  const from = p.lastPrintAt;
  const d = haversine(from, loc!);
  const n = Math.min(12, Math.floor(d / spacing));
  const heading = d > 0 ? bearing(from, loc!) : 0;
  for (let i = 1; i <= n; i++) {
    const at = lerpPoint(from, loc!, (i * spacing) / d);
    addFootprint(s, p.id, at, heading, false, ctx);
    p.lastPrintAt = at;
  }
}

function addFootprint(s: GameState, userId: string, at: LatLng, heading: number, isFake: boolean, ctx: Ctx) {
  s.footprints.push({
    id: uuid(), userId, lat: at.lat, lng: at.lng, heading, isFake,
    createdAt: ctx.now, expiresAt: ctx.now + tuningFor(s.mode).footprintLifeS * 1000,
  });
  const p = getPlayer(s, userId);
  if (p) sample(s, ctx, p, 'footprint', at);
}

const DECOY_PRINTS = 12;

/** Decoys appear one by one at running pace, so they look exactly like someone sprinting away. */
function tickDecoys(s: GameState, ctx: Ctx) {
  const spacing = tuningFor(s.mode).footprintSpacingM;
  for (const d of s.decoys) {
    while (d.nextIndex < DECOY_PRINTS && ctx.now >= d.nextAt) {
      const wobble = d.heading + Math.sin(d.nextIndex * 0.9) * 10;
      addFootprint(s, d.userId, destination(d.start, wobble, d.nextIndex * spacing), wobble, true, ctx);
      d.nextIndex++;
      d.nextAt += (spacing / 3.3) * 1000;
    }
  }
  s.decoys = s.decoys.filter((d) => d.nextIndex < DECOY_PRINTS);
}

/** Warning → frozen → free. */
function tickFreeze(s: GameState, p: Player, ctx: Ctx) {
  const f = p.freeze;
  if (!f || ctx.now < f.warnUntil) return;
  const t = tuningFor(s.mode);
  const loc = s.locations[p.id];
  if (!f.anchor && loc) {
    f.anchor = { lat: loc.lat, lng: loc.lng };
    emit(s, ctx, 'frozen', [p.id]);
  }
  if (ctx.now >= f.frozenUntil) {
    p.freeze = null;
    emit(s, ctx, 'freeze_over', [p.id]);
    return;
  }
  if (!f.moved && f.anchor && loc && haversine(f.anchor, loc) > t.freezeMoveToleranceM + Math.min(loc.accuracy, 15)) {
    f.moved = true;
    p.exposedUntil = f.frozenUntil + t.freezeExposeS * 1000;
    emit(s, ctx, 'freeze_moved', [p.id]);
  }
}

/** A whole village needs more pickups than a circle in a park. */
const dropScale = (s: GameState) => (s.config.outline ? 2 : 1);

export function spawnMission(s: GameState, ctx: Ctx, at?: LatLng): Mission {
  const t = tuningFor(s.mode);
  // Enough time to walk across the area, within reason.
  const size = boundaryAt(s, ctx.now).radiusM;
  const deadlineS = s.mode === 'demo' ? Math.max(75, size / 4) : Math.min(300, Math.max(90, 60 + size));
  const m: Mission = {
    id: uuid(), center: at ?? openSpot(s, ctx, t.missionRadiusM + 5), radiusM: t.missionRadiusM, createdAt: ctx.now,
    deadlineAt: ctx.now + deadlineS * 1000, holdS: t.missionHoldS, holderId: null, startedHoldingAt: null,
    emptySince: null, status: 'pending', endedAt: null,
  };
  s.missions.push(m);
  emit(s, ctx, 'mission_started', 'all');
  return m;
}

export const activeMission = (s: GameState) => s.missions.find((m) => m.status === 'pending' || m.status === 'holding');

function tickMissions(s: GameState, ctx: Ctx) {
  const t = tuningFor(s.mode);
  const m = activeMission(s);
  if (!m) {
    if (s.config.missionsEnabled && ctx.now >= s.nextMissionAt && s.endsAt! - ctx.now > 60_000) spawnMission(s, ctx);
    return;
  }
  const inside = freeHiders(s).filter((p) => s.locations[p.id] && haversine(s.locations[p.id], m.center) <= m.radiusM);
  if (m.status === 'pending') {
    if (inside.length) {
      Object.assign(m, { status: 'holding', holderId: inside[0].id, startedHoldingAt: ctx.now, emptySince: null });
      emit(s, ctx, 'mission_holding', 'seeker');
    } else if (ctx.now >= m.deadlineAt) failMission(s, m, ctx);
    return;
  }
  if (inside.length) {
    m.emptySince = null;
    if (!inside.some((p) => p.id === m.holderId)) m.holderId = inside[0].id;
    if (ctx.now - m.startedHoldingAt! >= m.holdS * 1000) completeMission(s, m, ctx);
    return;
  }
  m.emptySince ??= ctx.now;
  if (ctx.now - m.emptySince < t.missionLeaveGraceS * 1000) return;
  if (ctx.now >= m.deadlineAt) failMission(s, m, ctx);
  else Object.assign(m, { status: 'pending', holderId: null, startedHoldingAt: null, emptySince: null });
}

function completeMission(s: GameState, m: Mission, ctx: Ctx) {
  m.status = 'completed';
  m.endedAt = ctx.now;
  s.nextMissionAt = ctx.now + tuningFor(s.mode).missionGapS * 1000;
  const holder = getPlayer(s, m.holderId!)!;
  holder.stats.missions++;
  sample(s, ctx, holder, 'mission_completed', m.center, m.radiusM);
  emit(s, ctx, 'mission_completed', 'all', { userId: holder.id, name: holder.nickname });
  if (s.config.powerupsEnabled) {
    const type = pick(powerupsForRole('hider'), ctx.rng);
    grantPowerup(s, holder, type, ctx);
    emit(s, ctx, 'pickup', [holder.id], { powerup: type });
  }
}

export function failMission(s: GameState, m: Mission, ctx: Ctx) {
  m.status = 'failed';
  m.endedAt = ctx.now;
  s.nextMissionAt = ctx.now + tuningFor(s.mode).missionGapS * 1000;
  s.penaltyUntil = ctx.now + tuningFor(s.mode).penaltyS * 1000;
  emit(s, ctx, 'mission_failed', 'all');
  const any = s.players[0];
  if (any) sample(s, ctx, any, 'mission_failed', m.center, m.radiusM);
}

const pick = <T,>(xs: T[], rng: Rng): T => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))];

export function spawnDrop(s: GameState, ctx: Ctx, at?: LatLng) {
  const type = pick(Object.keys(POWERUP_ROLES) as PowerupType[], ctx.rng);
  const p = at ?? openSpot(s, ctx, 15);
  s.drops.push({ id: uuid(), lat: p.lat, lng: p.lng, type, createdAt: ctx.now });
}

export function grantPowerup(s: GameState, p: Player, type: PowerupType, ctx: Ctx) {
  s.powerups.push({ id: uuid(), userId: p.id, type, acquiredAt: ctx.now, usedAt: null });
}

const inventory = (s: GameState, userId: string) => s.powerups.filter((u) => u.userId === userId && u.usedAt === null && POWERUP_ROLES[u.type].length > 0);

function tickPickup(s: GameState, p: Player, ctx: Ctx) {
  const loc = s.locations[p.id];
  if (!loc || !s.drops.length) return;
  const t = tuningFor(s.mode);
  if (inventory(s, p.id).length >= t.inventoryMax) return;
  const i = s.drops.findIndex((d) => haversine(d, loc) <= t.pickupRadiusM);
  if (i < 0) return;
  const [drop] = s.drops.splice(i, 1);
  // A crate is never a dud: if the other team's item was inside, it turns into one of yours.
  const type = POWERUP_ROLES[drop.type].includes(p.role) ? drop.type : pick(powerupsForRole(p.role), ctx.rng);
  grantPowerup(s, p, type, ctx);
  p.stats.drops++;
  sample(s, ctx, p, 'pickup', drop);
  emit(s, ctx, 'pickup', [p.id], { powerup: type });
}

// ───────────────────────── actions ─────────────────────────

export function act(s: GameState, userId: string, a: GameAction, ctx: Ctx) {
  const me = getPlayer(s, userId);
  if (!me) throw new GameError('not_member');
  const host = () => {
    if (s.hostId !== userId) throw new GameError('not_host');
  };
  const inSetup = () => {
    if (s.status !== 'setup') throw new GameError('wrong_status');
  };
  const seeking = () => {
    if (s.status !== 'active') throw new GameError('wrong_status');
    if (me.role !== 'seeker') throw new GameError('not_seeker');
  };

  switch (a.type) {
    case 'reveal':
      seeking();
      return reveal(s, me, ctx);
    case 'freeze':
      seeking();
      return freeze(s, me, ctx);
    case 'catch':
      seeking();
      return catchHider(s, me, a.targetId, ctx);
    case 'use_powerup':
      if (s.status !== 'active') throw new GameError('wrong_status');
      return spendPowerup(s, me, a.powerupId, a.target, ctx);
    case 'set_role': {
      inSetup();
      // Players may pick their own side; only the host moves others.
      if (a.userId !== userId) host();
      const p = getPlayer(s, a.userId);
      if (p) p.role = p.initialRole = a.role;
      return;
    }
    case 'auto_balance': {
      host();
      inSetup();
      const order = [...s.players];
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(ctx.rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const n = suggestedSeekers(order.length);
      order.forEach((p, i) => (p.role = p.initialRole = i < n ? 'seeker' : 'hider'));
      return;
    }
    case 'kick':
      host();
      if (a.userId !== userId) removePlayer(s, a.userId, ctx);
      return;
    case 'configure':
      host();
      inSetup();
      s.config = { ...a.config, maxPlayers: Math.max(a.config.maxPlayers, s.players.length) };
      return;
    case 'start':
      host();
      inSetup();
      return start(s, ctx);
    case 'end':
      host();
      if (!isRunning(s)) throw new GameError('wrong_status');
      return finish(s, ctx, null, 'host_ended');
    case 'rematch':
      host();
      if (s.status !== 'ended') throw new GameError('wrong_status');
      return rematch(s);
    case 'chat':
    case 'chat_quick': {
      const text = a.type === 'chat' ? cleanChat(a.text) : '';
      if (a.type === 'chat' && !text) throw new GameError('chat_empty');
      if (chatWait(chatTimes(s.chat ?? [], userId), ctx.now) > 0) throw new GameError('chat_fast');
      return post(s, ctx.now, a.type === 'chat' ? { kind: 'text', ...author(me), text } : { kind: 'quick', ...author(me), quick: a.quick });
    }
    case 'leave':
      return removePlayer(s, userId, ctx);
  }
}

function start(s: GameState, ctx: Ctx) {
  if (!freeHiders(s).length || !seekers(s).length) throw new GameError('need_both_teams');
  s.status = 'head_start';
  s.startedAt = ctx.now;
  s.huntStartsAt = ctx.now + s.config.headStartS * 1000;
  s.endsAt = s.huntStartsAt + s.config.durationS * 1000;
  s.lastTickAt = ctx.now;
  s.roster = s.players.map((p) => ({ id: p.id, nickname: p.nickname, initialRole: p.initialRole }));
  emit(s, ctx, 'round_started', 'all');
  announce(s, ctx.now, { what: 'started' });
}

function rematch(s: GameState) {
  Object.assign(s, freshRound(), { status: 'setup', round: s.round + 1, locations: {}, events: [], outbox: [] });
  for (const p of s.players) {
    if (p.drawn) p.initialRole = 'hider';
    Object.assign(p, freshPlayerRound(), { role: p.initialRole, drawn: false });
  }
}

function reveal(s: GameState, me: Player, ctx: Ctx) {
  if (ctx.now < s.revealReadyAt) throw new GameError('cooldown');
  const t = tuningFor(s.mode);
  const boosted = s.revealBoosts > 0;
  if (boosted) s.revealBoosts--;
  const radiusM = boosted ? t.revealRadiusM / 2 : t.revealRadiusM;
  s.revealReadyAt = ctx.now + t.revealCooldownS * 1000;
  // One set of circles at a time: a fresh reveal replaces the stale one.
  s.reveals = [];
  const targets = freeHiders(s).filter((h) => s.locations[h.id]);
  for (const h of targets) {
    const center = offsetCenter(s.locations[h.id], radiusM, ctx.rng, t.revealOffsetMin, t.revealOffsetMax);
    s.reveals.push({
      id: uuid(), triggeredBy: me.id, targetUserId: h.id, center, radiusM,
      createdAt: ctx.now, expiresAt: ctx.now + t.revealLifeS * 1000,
    });
    sample(s, ctx, h, 'reveal', center, radiusM);
  }
  emit(s, ctx, 'reveal', 'all', { name: me.nickname, count: targets.length });
}

/** Circle centre that contains the target but is never on top of it. */
export function offsetCenter(target: LatLng, radiusM: number, rng: Rng, min = 0.3, max = 0.85): LatLng {
  return randomInDisc(target, radiusM * max, rng, radiusM * min);
}

function freeze(s: GameState, me: Player, ctx: Ctx) {
  if (ctx.now < s.freezeReadyAt) throw new GameError('cooldown');
  const t = tuningFor(s.mode);
  s.freezeReadyAt = ctx.now + t.freezeCooldownS * 1000;
  const from = seekers(s).map((p) => s.locations[p.id]).filter(Boolean);
  let count = 0;
  for (const h of freeHiders(s)) {
    const loc = s.locations[h.id];
    if (!loc || h.freeze || !from.some((f) => haversine(f, loc) <= s.config.freezeRangeM)) continue;
    if (h.wardActive) {
      h.wardActive = false;
      emit(s, ctx, 'ward_blocked', [h.id]);
      continue;
    }
    const warnUntil = ctx.now + t.freezeWarnS * 1000;
    h.freeze = { startedAt: ctx.now, warnUntil, frozenUntil: warnUntil + t.freezeHoldS * 1000, anchor: null, moved: false };
    emit(s, ctx, 'freeze_warning', [h.id]);
    count++;
  }
  sample(s, ctx, me, 'freeze', undefined, s.config.freezeRangeM);
  emit(s, ctx, 'freeze_used', 'seeker', { name: me.nickname, count });
}

function catchHider(s: GameState, me: Player, targetId: string, ctx: Ctx) {
  const target = getPlayer(s, targetId);
  if (!target || !isFreeHider(target)) throw new GameError('not_catchable');
  if (ctx.now < me.catchBlockedUntil) throw new GameError('cooldown');
  const t = tuningFor(s.mode);
  const a = s.locations[me.id];
  const b = s.locations[target.id];
  if (a && b && haversine(a, b) > t.catchRangeM + Math.min(40, a.accuracy) + Math.min(40, b.accuracy)) {
    // Without this pause, "too far" could be spammed to probe where hiders are.
    me.catchBlockedUntil = ctx.now + t.catchRetryS * 1000;
    throw new GameError('too_far');
  }
  sample(s, ctx, target, 'catch');
  Object.assign(target, {
    role: 'seeker', isCaught: true, caughtAt: ctx.now, caughtBy: me.id, freeze: null, wardActive: false,
    exposedUntil: 0, isRunning: false, stamina: 100, lastPrintAt: null,
  });
  me.stats.catches++;
  // Hider-only items are useless to a seeker.
  s.powerups = s.powerups.filter((u) => u.userId !== target.id || u.usedAt !== null || POWERUP_ROLES[u.type].includes('seeker'));
  s.reveals = s.reveals.filter((r) => r.targetUserId !== target.id);
  s.decoys = s.decoys.filter((d) => d.userId !== target.id);
  emit(s, ctx, 'catch', 'all', { userId: me.id, name: me.nickname, targetId: target.id, target: target.nickname });
  announce(s, ctx.now, { what: 'caught', name: me.nickname, target: target.nickname });
  checkWin(s, ctx);
}

function spendPowerup(s: GameState, me: Player, powerupId: string, target: LatLng | undefined, ctx: Ctx) {
  const u = inventory(s, me.id).find((x) => x.id === powerupId);
  if (!u) throw new GameError('no_powerup');
  if (!POWERUP_ROLES[u.type].includes(me.role)) throw new GameError('wrong_role');
  const t = tuningFor(s.mode);
  const loc = s.locations[me.id];

  switch (u.type) {
    case 'ward':
      me.wardActive = true;
      break;
    case 'reveal_boost':
      s.revealBoosts++;
      if (s.revealReadyAt > ctx.now) s.revealReadyAt = ctx.now + (s.revealReadyAt - ctx.now) / 2;
      break;
    case 'fake_footprints': {
      if (!loc) throw new GameError('no_powerup');
      s.decoys.push({ userId: me.id, start: { lat: loc.lat, lng: loc.lng }, heading: decoyHeading(s, me.id, ctx), nextIndex: 1, nextAt: ctx.now });
      break;
    }
    case 'flare': {
      const at = target ?? loc;
      if (!at) throw new GameError('no_powerup');
      if (loc && haversine(loc, at) > t.flareRangeM + 5) throw new GameError('flare_range');
      s.flares.push({
        id: uuid(), userId: me.id, team: me.role, lat: at.lat, lng: at.lng, radiusM: t.flareRadiusM,
        createdAt: ctx.now, expiresAt: ctx.now + t.flareS * 1000,
      });
      sample(s, ctx, me, 'flare', at, t.flareRadiusM);
      emit(s, ctx, 'flare', 'all');
      break;
    }
  }
  u.usedAt = ctx.now;
  me.stats.powerupsUsed++;
  emit(s, ctx, 'powerup_used', u.type === 'reveal_boost' ? 'seeker' : [me.id], { powerup: u.type, name: me.nickname });
}

/** Away from where the player is really going, and not straight out of bounds. */
function decoyHeading(s: GameState, userId: string, ctx: Ctx): number {
  const loc = s.locations[userId];
  const moving = loc.speed > 0.6 && loc.heading !== null;
  const base = moving ? (loc.heading! + 180) % 360 : ctx.rng() * 360;
  const len = DECOY_PRINTS * tuningFor(s.mode).footprintSpacingM;
  const radius = boundaryAt(s, ctx.now).radiusM;
  const ok = (h: number) => {
    const end = destination(loc, h, len);
    return pastBoundary(s.config, radius, end) < 0 && !s.config.zones.some((z) => inZone(end, z));
  };
  for (const turn of [0, 25, -25, 50, -50, 80, -80]) if (ok((base + turn + 360) % 360)) return (base + turn + 360) % 360;
  const inward = bearing(loc, s.config.center);
  return moving && Math.abs(angleDiff(inward, loc.heading!)) < 40 ? (inward + 70) % 360 : inward;
}

// ───────────────────────── endings ─────────────────────────

function checkWin(s: GameState, ctx: Ctx, emptied: EndReason = 'all_caught') {
  if (!isRunning(s)) return;
  if (!freeHiders(s).length) finish(s, ctx, 'seeker', emptied);
  else if (!seekers(s).length) finish(s, ctx, 'hider', 'no_seekers');
}

export function finish(s: GameState, ctx: Ctx, winner: Role | null, reason: EndReason) {
  for (const p of s.players) sample(s, ctx, p, null);
  Object.assign(s, {
    status: 'ended', endedAt: reason === 'time' ? Math.min(ctx.now, s.endsAt!) : ctx.now, winner, endReason: reason,
    // The round is over, so live positions have no further purpose.
    locations: {}, reveals: [], footprints: [], drops: [], flares: [], decoys: [], penaltyUntil: 0,
    summary: s.players.map((p) => ({
      ...p.stats, id: p.id, nickname: p.nickname, initialRole: p.initialRole, isCaught: p.isCaught, caughtAt: p.caughtAt, isBot: p.isBot,
    })),
  });
  for (const m of s.missions) if (m.status === 'pending' || m.status === 'holding') m.status = 'failed';
  for (const p of s.players) Object.assign(p, { freeze: null, isRunning: false, outsideSince: null, zoneId: null });
  emit(s, ctx, 'round_ended', 'all', winner ? { winner } : {});
  announce(s, ctx.now, { what: 'ended', ...(winner ? { winner } : {}) });
}
