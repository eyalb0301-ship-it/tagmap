import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameState } from '@/engine';
import type { HostPreset, Profile, Replay, ReplayMeta } from '@/lib/contracts';
import { NEWS } from '@/lib/news';
import { project } from './project';
import type { ProfilePatch, StatRow, Store } from './store';

/* eslint-disable @typescript-eslint/no-explicit-any */
const toProfile = (r: any): Profile => ({
  id: r.id, nickname: r.nickname, isGuest: r.is_guest, ageVerified: r.age_verified_at !== null, totalGames: r.total_games,
  totalDistanceM: r.total_distance_m, estimatedSteps: r.estimated_steps, timeHiderS: r.time_hider_s, timeSeekerS: r.time_seeker_s,
  catches: r.catches_count, missions: r.missions_completed, powerupsUsed: r.powerups_used, optInStats: r.opt_in_stats,
  optInReplays: r.opt_in_replays, optInCommunity: r.opt_in_community_distance,
});
const toMeta = (r: any): ReplayMeta => ({
  lobbyId: r.lobby_id, round: r.round, config: r.config, players: r.players, startedAt: Date.parse(r.started_at),
  endedAt: r.ended_at ? Date.parse(r.ended_at) : null, winner: r.winner,
});

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Supabase: ${res.error.message}`);
  return res.data;
}

/** Uses the service role key, so it runs on the server only. Row level security covers direct client reads. */
export class SupabaseStore implements Store {
  readonly kind = 'supabase' as const;
  readonly db: SupabaseClient;

  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async getProfile(id: string, isGuest?: boolean) {
    const row = ok(await this.db.from('profiles').select().eq('id', id).maybeSingle());
    if (!row) return toProfile(ok(await this.db.from('profiles').upsert({ id, is_guest: isGuest ?? true }).select().single()));
    if (isGuest !== undefined && row.is_guest !== isGuest) {
      return toProfile(ok(await this.db.from('profiles').update({ is_guest: isGuest }).eq('id', id).select().single()));
    }
    return toProfile(row);
  }

  async updateProfile(id: string, p: ProfilePatch) {
    const patch = {
      ...(p.nickname !== undefined && { nickname: p.nickname }),
      ...(p.ageVerified && { age_verified_at: new Date().toISOString() }),
      ...(p.optInStats !== undefined && { opt_in_stats: p.optInStats }),
      ...(p.optInReplays !== undefined && { opt_in_replays: p.optInReplays }),
      ...(p.optInCommunity !== undefined && { opt_in_community_distance: p.optInCommunity }),
    };
    await this.getProfile(id);
    if (Object.keys(patch).length) ok(await this.db.from('profiles').update(patch).eq('id', id));
    return this.getProfile(id);
  }

  async load(id: string) {
    const row = ok(await this.db.from('lobby_state').select('state, version').eq('lobby_id', id).maybeSingle());
    return row ? { state: row.state as GameState, version: Number(row.version) } : null;
  }

  async findByCode(code: string) {
    return ok(await this.db.from('lobbies').select('id').eq('join_code', code).maybeSingle())?.id ?? null;
  }

  async commit(state: GameState, expected: number, notify: boolean) {
    const p = project(state, Date.now());
    const res = await this.db.rpc('commit_lobby', { p_expected: expected, p_state: { ...state, outbox: [] }, p, p_notify: notify });
    // A join code collision on create: report failure so the caller draws another.
    if (res.error?.code === '23505' && expected === 0) return false;
    const done = ok(res) as boolean;
    if (done) state.outbox = [];
    return done;
  }

  async lobbiesOf(userId: string) {
    return (ok(await this.db.from('lobby_players').select('lobby_id').eq('user_id', userId)) ?? []).map((r) => r.lobby_id as string);
  }

  async applyStats(rows: StatRow[]) {
    ok(await this.db.rpc('apply_round_stats', { p_rows: rows }));
  }

  async listReplays(userId: string) {
    const rows = ok(await this.db.from('replay_sessions').select().contains('players', JSON.stringify([{ id: userId }]))
      .not('ended_at', 'is', null).order('started_at', { ascending: false }).limit(50));
    return (rows ?? []).map(toMeta);
  }

  async getReplay(userId: string, lobbyId: string, round: number): Promise<Replay | null> {
    const r = ok(await this.db.rpc('get_replay', { p_user: userId, p_lobby: lobbyId, p_round: round })) as any;
    return r ? { ...toMeta(r), samples: r.samples } : null;
  }

  async eraseRoutes(userId: string, lobbyId?: string, round?: number) {
    ok(await this.db.rpc('erase_routes', { p_user: userId, p_lobby: lobbyId ?? null, p_round: round ?? null }));
  }

  async listPresets(userId: string) {
    return (ok(await this.db.from('host_presets').select('id, name, config').eq('user_id', userId).order('created_at')) ?? []) as HostPreset[];
  }

  async savePreset(userId: string, preset: Omit<HostPreset, 'id'>) {
    ok(await this.db.from('host_presets').delete().eq('user_id', userId).eq('name', preset.name));
    return ok(await this.db.from('host_presets').insert({ user_id: userId, ...preset }).select('id, name, config').single()) as HostPreset;
  }

  async deletePreset(userId: string, id: string) {
    ok(await this.db.from('host_presets').delete().eq('user_id', userId).eq('id', id));
  }

  async communityDistance() {
    return ok(await this.db.from('community_stats').select('total_distance_m').single())?.total_distance_m ?? 0;
  }

  async news() {
    const rows = ok(await this.db.from('news_items').select().lte('published_at', new Date().toISOString()).order('published_at', { ascending: false }).limit(30));
    if (!rows?.length) return NEWS;
    return rows.map((r) => ({ id: r.id, title: { he: r.title_he, en: r.title_en }, body: { he: r.body_he, en: r.body_en }, publishedAt: Date.parse(r.published_at) }));
  }

  async exportPlayer(userId: string) {
    const [data, games] = await Promise.all([
      this.db.rpc('export_player', { p_user: userId }),
      this.lobbiesOf(userId).then((ids) => Promise.all(ids.map((id) => this.load(id)))),
    ]);
    const chatMessages = games.flatMap((g) => (g?.state.chat ?? []).filter((m) => m.kind !== 'system' && m.userId === userId));
    return { ...ok(data), chatMessages };
  }

  async deletePlayer(userId: string) {
    ok(await this.db.rpc('delete_player', { p_user: userId }));
    const { error } = await this.db.auth.admin.deleteUser(userId);
    if (error) throw new Error(`Supabase: ${error.message}`);
  }

  async cleanup() {
    return ok(await this.db.rpc('cleanup_expired'));
  }
}
