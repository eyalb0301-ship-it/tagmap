import { uuid, type GameState, type ReplaySample } from '@/engine';
import { STEP_M, type HostPreset, type Profile, type Replay, type ReplayMeta } from '@/lib/contracts';
import { NEWS } from '@/lib/news';
import { replayMeta } from './project';
import type { ProfilePatch, StatRow, Store } from './store';

const DAY = 24 * 3600 * 1000;
type StoredSample = ReplaySample & { expiresAt: number | null };

/**
 * Zero-setup backend: everything lives in this Node process and vanishes with it.
 * Phones on the same server can really play together; it is not meant for serverless hosting.
 */
export class MemoryStore implements Store {
  readonly kind = 'local' as const;
  private profiles = new Map<string, Profile>();
  private games = new Map<string, { state: GameState; version: number; activeAt: number }>();
  private replays = new Map<string, { meta: ReplayMeta; samples: StoredSample[] }>();
  private presets = new Map<string, HostPreset[]>();
  private community = 0;

  async getProfile(id: string, isGuest = true) {
    let p = this.profiles.get(id);
    if (!p) {
      p = {
        id, nickname: '', isGuest, ageVerified: false, totalGames: 0, totalDistanceM: 0, estimatedSteps: 0, timeHiderS: 0, timeSeekerS: 0,
        catches: 0, missions: 0, powerupsUsed: 0, optInStats: false, optInReplays: false, optInCommunity: false,
      };
      this.profiles.set(id, p);
    }
    return { ...p };
  }

  async updateProfile(id: string, patch: ProfilePatch) {
    await this.getProfile(id);
    Object.assign(this.profiles.get(id)!, patch);
    return this.getProfile(id);
  }

  async load(id: string) {
    const g = this.games.get(id);
    return g ? { state: structuredClone(g.state), version: g.version } : null;
  }

  async findByCode(code: string) {
    for (const g of this.games.values()) if (g.state.code === code) return g.state.id;
    return null;
  }

  async commit(state: GameState, expected: number) {
    const cur = this.games.get(state.id);
    if ((cur?.version ?? 0) !== expected) return false;
    if (expected === 0) {
      if (await this.findByCode(state.code)) return false;
      await this.cleanup();
    }
    if (state.startedAt) {
      const key = `${state.id}:${state.round}`;
      const r = this.replays.get(key) ?? { meta: replayMeta(state), samples: [] };
      Object.assign(r.meta, { endedAt: state.endedAt, winner: state.winner });
      for (const s of state.outbox) {
        r.samples.push({ ...s, expiresAt: this.profiles.get(s.userId)?.optInReplays ? null : Date.now() + DAY });
      }
      this.replays.set(key, r);
    }
    state.outbox = [];
    this.games.set(state.id, { state: structuredClone(state), version: expected + 1, activeAt: Date.now() });
    return true;
  }

  async lobbiesOf(userId: string) {
    return [...this.games.values()].filter((g) => g.state.players.some((p) => p.id === userId)).map((g) => g.state.id);
  }

  async applyStats(rows: StatRow[]) {
    for (const r of rows) {
      const p = this.profiles.get(r.user_id);
      if (!p) continue;
      if (p.optInCommunity) this.community += r.distance_m;
      if (!p.optInStats) continue;
      p.totalGames++;
      p.totalDistanceM += r.distance_m;
      p.estimatedSteps = Math.round(p.totalDistanceM / STEP_M);
      p.timeHiderS += r.time_hider_s;
      p.timeSeekerS += r.time_seeker_s;
      p.catches += r.catches;
      p.missions += r.missions;
      p.powerupsUsed += r.powerups_used;
    }
  }

  private live = (s: StoredSample) => s.expiresAt === null || s.expiresAt > Date.now();
  private mine = (m: ReplayMeta, userId: string) => m.endedAt !== null && m.players.some((p) => p.id === userId);

  async listReplays(userId: string) {
    return [...this.replays.values()]
      .filter((r) => this.mine(r.meta, userId) && r.samples.some(this.live))
      .map((r) => r.meta)
      .sort((a, b) => b.startedAt - a.startedAt);
  }

  async getReplay(userId: string, lobbyId: string, round: number): Promise<Replay | null> {
    const r = this.replays.get(`${lobbyId}:${round}`);
    if (!r || !this.mine(r.meta, userId)) return null;
    return { ...r.meta, samples: r.samples.filter(this.live).map(({ expiresAt: _, ...s }) => s) };
  }

  async eraseRoutes(userId: string, lobbyId?: string, round?: number) {
    for (const [key, r] of this.replays) {
      if (lobbyId && key !== `${lobbyId}:${round}`) continue;
      r.samples = r.samples.filter((s) => s.userId !== userId);
    }
  }

  async listPresets(userId: string) {
    return this.presets.get(userId) ?? [];
  }

  async savePreset(userId: string, preset: Omit<HostPreset, 'id'>) {
    const saved = { ...preset, id: uuid() };
    this.presets.set(userId, [...(this.presets.get(userId) ?? []).filter((p) => p.name !== preset.name), saved]);
    return saved;
  }

  async deletePreset(userId: string, id: string) {
    this.presets.set(userId, (this.presets.get(userId) ?? []).filter((p) => p.id !== id));
  }

  async communityDistance() {
    return this.community;
  }

  async news() {
    return NEWS;
  }

  async exportPlayer(userId: string) {
    const active = [...this.games.values()].map((g) => g.state).filter((s) => s.players.some((p) => p.id === userId));
    return {
      profile: await this.getProfile(userId),
      presets: await this.listPresets(userId),
      activeLobbies: active.map((s) => ({ lobbyId: s.id, status: s.status, ...s.players.find((p) => p.id === userId) })),
      currentLocation: active.flatMap((s) => s.locations[userId] ?? []),
      powerups: active.flatMap((s) => s.powerups.filter((u) => u.userId === userId)),
      chatMessages: active.flatMap((s) => (s.chat ?? []).filter((m) => m.kind !== 'system' && m.userId === userId)),
      replaySamples: [...this.replays.values()].flatMap((r) =>
        r.samples.filter((s) => s.userId === userId).map((s) => ({ lobbyId: r.meta.lobbyId, round: r.meta.round, ...s }))),
    };
  }

  async deletePlayer(userId: string) {
    await this.eraseRoutes(userId);
    for (const r of this.replays.values()) r.meta.players = r.meta.players.filter((p) => p.id !== userId);
    this.presets.delete(userId);
    this.profiles.delete(userId);
  }

  async cleanup() {
    const old = Date.now() - DAY;
    let lobbies = 0;
    for (const [id, g] of this.games) if (g.activeAt < old && this.games.delete(id)) lobbies++;
    for (const [key, r] of this.replays) {
      r.samples = r.samples.filter(this.live);
      if (!r.samples.length && r.meta.startedAt < old) this.replays.delete(key);
    }
    return { lobbies };
  }
}
