/** Flattens engine state into the relational tables. Pure, so the SQL can be tested against it. */
import { getPlayer, pinReason, type GameState } from '@/engine';
import type { ReplayMeta } from '@/lib/contracts';

const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null);

export function replayMeta(s: GameState): ReplayMeta {
  const { center, radiusM, outline, zones, shrinkingEnabled, shrinkIntervalS, headStartS } = s.config;
  return {
    lobbyId: s.id, round: s.round, config: { center, radiusM, outline, zones, shrinkingEnabled, shrinkIntervalS, headStartS },
    players: s.roster,
    startedAt: s.startedAt ?? 0, endedAt: s.endedAt, winner: s.winner,
  };
}

export function project(s: GameState, now: number) {
  const c = s.config;
  const lobby_id = s.id;
  const meta = replayMeta(s);
  return {
    lobby: {
      id: s.id, join_code: s.code, host_id: s.hostId || null, status: s.status, round: s.round,
      center_lat: c.center.lat, center_lng: c.center.lng, radius_m: c.radiusM, shrinking_enabled: c.shrinkingEnabled,
      shrink_interval_s: c.shrinkIntervalS, head_start_s: c.headStartS, duration_s: c.durationS, missions_enabled: c.missionsEnabled,
      powerups_enabled: c.powerupsEnabled, max_players: c.maxPlayers, freeze_range_m: c.freezeRangeM, preset_name: c.presetName,
      started_at: iso(s.startedAt), ends_at: iso(s.endsAt), created_at: iso(s.createdAt), last_active_at: iso(now),
    },
    players: s.players.map((p) => ({
      user_id: p.id, nickname: p.nickname, role: p.role, is_caught: p.isCaught, caught_at: iso(p.caughtAt), caught_by: p.caughtBy,
      frozen_until: iso(p.freeze?.frozenUntil ?? null), ward_active: p.wardActive, stamina: Math.round(p.stamina),
      is_running: p.isRunning, joined_at: iso(p.joinedAt),
    })),
    locations: Object.entries(s.locations).flatMap(([user_id, l]) => {
      const target = getPlayer(s, user_id);
      if (!target) return [];
      return [{
        user_id, lat: l.lat, lng: l.lng, accuracy: l.accuracy, speed_mps: l.speed, updated_at: iso(l.at),
        visible_to: s.players.filter((v) => v.id !== user_id && pinReason(s, v, target, now)).map((v) => v.id),
      }];
    }),
    zones: c.zones.map((z) => ({
      label: z.label,
      ...(z.kind === 'circle'
        ? { center_lat: z.center.lat, center_lng: z.center.lng, radius_m: z.radiusM }
        : { polygon_geojson: { type: 'Polygon', coordinates: [[...z.points, z.points[0]].map((p) => [p.lng, p.lat])] } }),
    })),
    reveals: s.reveals.map((r) => ({
      id: r.id, lobby_id, triggered_by: r.triggeredBy, target_user_id: r.targetUserId, offset_lat: r.center.lat, offset_lng: r.center.lng,
      radius_m: r.radiusM, created_at: iso(r.createdAt), expires_at: iso(r.expiresAt),
    })),
    footprints: s.footprints.map((f) => ({
      id: f.id, lobby_id, user_id: f.userId, lat: f.lat, lng: f.lng, heading: f.heading, is_fake: f.isFake,
      created_at: iso(f.createdAt), expires_at: iso(f.expiresAt),
    })),
    missions: s.missions.map((m) => ({
      id: m.id, lobby_id, center_lat: m.center.lat, center_lng: m.center.lng, radius_m: m.radiusM, deadline_at: iso(m.deadlineAt),
      hold_duration_s: m.holdS, current_holder_id: m.holderId, status: m.status, started_holding_at: iso(m.startedHoldingAt),
    })),
    drops: s.drops.map((d) => ({ id: d.id, lobby_id, lat: d.lat, lng: d.lng, powerup_type: d.type })),
    powerups: s.powerups.map((u) => ({
      id: u.id, lobby_id, user_id: u.userId, powerup_type: u.type, acquired_at: iso(u.acquiredAt), used_at: iso(u.usedAt),
    })),
    session: s.startedAt
      ? {
          lobby_id, round: s.round, config: meta.config, players: meta.players, started_at: iso(s.startedAt),
          ended_at: iso(s.endedAt), winner: s.winner,
        }
      : null,
    samples: s.outbox.map((x) => ({
      user_id: x.userId, lat: x.lat, lng: x.lng, role: x.role, event_type: x.event, radius_m: x.radiusM ?? null, recorded_at: iso(x.at),
    })),
  };
}
