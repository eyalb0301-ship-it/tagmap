/**
 * What one player is allowed to know. Every client, including the bots, only ever sees a PlayerView,
 * so hidden positions never leave the server (or, in the demo, the simulation store).
 */
import { POWERUP_ROLES, tuningFor } from './config';
import { activeMission, boundaryAt, freeHiders, getPlayer, isFreeHider } from './engine';
import { haversine } from './geo';
import type {
  ChatNote, EndReason, GameConfig, GameEvent, GameMode, GameState, LatLng, LobbyStatus, Mission, Player, PlayerPowerup, PlayerStats, Role, SummaryRow,
} from './types';

export type PinReason = 'self' | 'team' | 'penalty' | 'exposed' | 'outside' | 'flare' | 'sight' | 'debug';

export interface Pin extends LatLng {
  userId: string;
  nickname: string;
  role: Role;
  accuracy: number;
  reason: PinReason;
}

export interface ViewPlayer {
  id: string;
  nickname: string;
  role: Role;
  isCaught: boolean;
  isHost: boolean;
  isBot: boolean;
  /** Not heard from for a while. */
  away: boolean;
  /** During a round, in whole hundreds of steps. An exact count would tell a seeker the moment a hider moves. */
  walkedM?: number;
}

export interface ViewMe extends ViewPlayer {
  location: (LatLng & { accuracy: number; speed: number; heading: number | null }) | null;
  stamina: number;
  isRunning: boolean;
  wardActive: boolean;
  freeze: { phase: 'warning' | 'frozen'; until: number; moved: boolean } | null;
  outsideSince: number | null;
  exposed: boolean;
  zoneLabel: string | null;
  stats: PlayerStats;
}

export interface ViewFootprint extends LatLng {
  id: string;
  heading: number;
  createdAt: number;
  expiresAt: number;
  /** Only ever set on the owner's own decoys. */
  decoy?: true;
}

export interface PlayerView {
  id: string;
  code: string;
  mode: GameMode;
  status: LobbyStatus;
  round: number;
  now: number;
  config: GameConfig;
  startedAt: number | null;
  huntStartsAt: number | null;
  endsAt: number | null;
  endedAt: number | null;
  winner: Role | null;
  endReason: EndReason | null;
  me: ViewMe | null;
  players: ViewPlayer[];
  hidersLeft: number;
  boundary: { radiusM: number; nextRadiusM: number | null; nextShrinkAt: number | null };
  pins: Pin[];
  reveals: { id: string; center: LatLng; radiusM: number; createdAt: number; expiresAt: number }[];
  footprints: ViewFootprint[];
  mission: Pick<Mission, 'id' | 'center' | 'radiusM' | 'deadlineAt' | 'holdS' | 'startedHoldingAt' | 'status'> | null;
  drops: ({ id: string } & LatLng)[];
  flares: ({ id: string; radiusM: number; createdAt: number; expiresAt: number } & LatLng)[];
  powerups: PlayerPowerup[];
  /** Seekers only: shared team cooldowns. */
  abilities: { revealReadyAt: number; freezeReadyAt: number; revealBoosts: number; revealCooldownS: number; freezeCooldownS: number } | null;
  penaltyUntil: number;
  events: Omit<GameEvent, 'audience'>[];
  /** Players only. */
  chat: ChatNote[];
  summary: SummaryRow[] | null;
}

const WALKED_STEP_M = 75;
const AWAY_MS = 32_000;

/**
 * The single rule for who may see whose live position, and why. null = may not.
 * Seekers see their team, and hiders whenever the rules expose them. Hiders see nobody but themselves.
 */
export function pinReason(s: GameState, viewer: Player, target: Player, now: number): PinReason | null {
  if (viewer.id === target.id) return 'self';
  if (s.status !== 'active' && s.status !== 'head_start') return null;
  // Bots have no eyes, so theirs are simulated. People look up from the screen.
  const eyes = viewer.role === 'seeker' || viewer.isBot;
  if (!eyes) return null;
  if (viewer.role === 'seeker' && target.role === 'seeker') return 'team';
  if (viewer.role === target.role || s.status !== 'active') return null;

  const at = s.locations[target.id];
  if (!at) return null;
  if (viewer.role === 'seeker') {
    if (s.penaltyUntil > now) return 'penalty';
    if (target.exposedUntil > now) return target.outsideSince !== null ? 'outside' : 'exposed';
    if (at.speed > 0.7 && s.flares.some((f) => f.team === 'seeker' && f.expiresAt > now && haversine(f, at) <= f.radiusM)) return 'flare';
  }
  const t = tuningFor(s.mode);
  const sight = t.sightRangeM * (at.speed < 0.4 ? t.stillSightFactor : 1);
  const me = s.locations[viewer.id];
  if (sight && me && haversine(me, at) <= sight) return 'sight';
  return null;
}

const canSeeEvent = (e: GameEvent, me: Player | undefined, god: boolean) =>
  e.audience === 'all' || (Array.isArray(e.audience) ? !!me && e.audience.includes(me.id) : god || e.audience === me?.role);

export function viewFor(s: GameState, userId: string | null, now: number, opts: { god?: boolean } = {}): PlayerView {
  const god = opts.god ?? false;
  const me = userId ? getPlayer(s, userId) : undefined;
  const t = tuningFor(s.mode);
  const seeker = me?.role === 'seeker';
  const running = s.status === 'head_start' || s.status === 'active';
  const toView = (p: Player): ViewPlayer => ({
    id: p.id, nickname: p.nickname, role: p.role, isCaught: p.isCaught, isHost: p.id === s.hostId, isBot: p.isBot,
    away: s.mode === 'live' && p.id !== userId && now - p.lastSeenAt > AWAY_MS,
    ...(running && p.stats.distanceM >= WALKED_STEP_M ? { walkedM: Math.floor(p.stats.distanceM / WALKED_STEP_M) * WALKED_STEP_M } : {}),
  });

  const pins: Pin[] = [];
  for (const p of s.players) {
    const loc = s.locations[p.id];
    if (!loc) continue;
    const reason = (me && pinReason(s, me, p, now)) ?? (god ? 'debug' : null);
    if (reason && reason !== 'self') {
      pins.push({ userId: p.id, nickname: p.nickname, role: p.role, lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, reason });
    }
  }

  const mission = activeMission(s);
  const loc = me && s.locations[me.id];
  const f = me?.freeze;
  const hiding = me?.role === 'hider' && !god && running;
  // Someone holding a mission stands in its circle, so other hiders are not told that it is being held.
  const holding = mission?.status === 'holding' && (!hiding || (!!loc && haversine(loc, mission.center) <= mission.radiusM));

  return {
    id: s.id, code: s.code, mode: s.mode, status: s.status, round: s.round, now, config: s.config,
    startedAt: s.startedAt, huntStartsAt: s.huntStartsAt, endsAt: s.endsAt, endedAt: s.endedAt, winner: s.winner, endReason: s.endReason,
    me: me
      ? {
          ...toView(me),
          location: loc ? { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, speed: loc.speed, heading: loc.heading } : null,
          stamina: me.stamina, isRunning: me.isRunning, wardActive: me.wardActive,
          freeze: f ? { phase: now < f.warnUntil ? 'warning' : 'frozen', until: now < f.warnUntil ? f.warnUntil : f.frozenUntil, moved: f.moved } : null,
          outsideSince: me.outsideSince,
          exposed: isFreeHider(me) && s.status === 'active' && (s.penaltyUntil > now || me.exposedUntil > now),
          zoneLabel: s.config.zones.find((z) => z.id === me.zoneId)?.label ?? (me.zoneId ? '' : null),
          stats: me.stats,
        }
      : null,
    players: s.players.map(toView),
    hidersLeft: freeHiders(s).length,
    boundary: boundaryAt(s, now),
    pins,
    reveals: seeker || god
      ? s.reveals.map(({ id, center, radiusM, createdAt, expiresAt }) => ({ id, center, radiusM, createdAt, expiresAt }))
      : [],
    footprints: s.footprints
      .filter((p) => seeker || god || p.userId === me?.id)
      .map((p) => ({
        id: p.id, lat: p.lat, lng: p.lng, heading: p.heading, createdAt: p.createdAt, expiresAt: p.expiresAt,
        ...(p.isFake && ((!seeker && p.userId === me?.id) || (god && !me)) ? { decoy: true as const } : {}),
      })),
    mission: mission
      ? {
          id: mission.id, center: mission.center, radiusM: mission.radiusM, deadlineAt: mission.deadlineAt, holdS: mission.holdS,
          startedHoldingAt: holding ? mission.startedHoldingAt : null, status: holding ? 'holding' : 'pending',
        }
      : null,
    // The item inside stays a surprise until someone picks it up.
    drops: s.drops.map(({ id, lat, lng }) => ({ id, lat, lng })),
    flares: (hiding ? [] : s.flares).map(({ id, lat, lng, radiusM, createdAt, expiresAt }) => ({ id, lat, lng, radiusM, createdAt, expiresAt })),
    powerups: me ? s.powerups.filter((u) => u.userId === me.id && u.usedAt === null && POWERUP_ROLES[u.type].length > 0) : [],
    abilities: seeker || (god && !me)
      ? { revealReadyAt: s.revealReadyAt, freezeReadyAt: s.freezeReadyAt, revealBoosts: s.revealBoosts, revealCooldownS: t.revealCooldownS, freezeCooldownS: t.freezeCooldownS }
      : null,
    penaltyUntil: s.penaltyUntil,
    events: s.events.filter((e) => canSeeEvent(e, me, god)).slice(-120).map(({ id, at, type, data }) => ({
      // The place is on the map, so a name would say where that hider was.
      id, at, type, data: hiding && type === 'mission_completed' && data.userId !== me.id ? {} : data,
    })),
    chat: me ? (s.chat ?? []) : [],
    summary: s.summary,
  };
}
