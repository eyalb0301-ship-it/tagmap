import type { GameState } from '@/engine';
import type { HostPreset, NewsItem, Profile, Replay, ReplayMeta } from '@/lib/contracts';

export interface StatRow {
  user_id: string;
  distance_m: number;
  time_hider_s: number;
  time_seeker_s: number;
  catches: number;
  missions: number;
  powerups_used: number;
}

export type ProfilePatch = Partial<Pick<Profile, 'nickname' | 'optInStats' | 'optInReplays' | 'optInCommunity'>> & { ageVerified?: true };

/** Everything the API needs from storage. Two implementations: Supabase, and in-memory when it is not configured. */
export interface Store {
  readonly kind: 'supabase' | 'local';
  getProfile(id: string, isGuest?: boolean): Promise<Profile>;
  updateProfile(id: string, patch: ProfilePatch): Promise<Profile>;

  load(id: string): Promise<{ state: GameState; version: number } | null>;
  findByCode(code: string): Promise<string | null>;
  /** Compare-and-swap on `expected` (0 = create). Drains state.outbox. False means: reload and try again. */
  commit(state: GameState, expected: number, notify: boolean): Promise<boolean>;
  lobbiesOf(userId: string): Promise<string[]>;

  applyStats(rows: StatRow[]): Promise<void>;
  listReplays(userId: string): Promise<ReplayMeta[]>;
  getReplay(userId: string, lobbyId: string, round: number): Promise<Replay | null>;
  eraseRoutes(userId: string, lobbyId?: string, round?: number): Promise<void>;

  listPresets(userId: string): Promise<HostPreset[]>;
  savePreset(userId: string, preset: Omit<HostPreset, 'id'>): Promise<HostPreset>;
  deletePreset(userId: string, id: string): Promise<void>;

  communityDistance(): Promise<number>;
  news(): Promise<NewsItem[]>;
  exportPlayer(userId: string): Promise<unknown>;
  deletePlayer(userId: string): Promise<void>;
  cleanup(): Promise<unknown>;
}
