/** Shapes shared by the API and the browser. */
import type { GameConfig, LatLng, ReplaySample, Role } from '@/engine';

export interface Profile {
  id: string;
  nickname: string;
  isGuest: boolean;
  ageVerified: boolean;
  totalGames: number;
  totalDistanceM: number;
  estimatedSteps: number;
  timeHiderS: number;
  timeSeekerS: number;
  catches: number;
  missions: number;
  powerupsUsed: number;
  optInStats: boolean;
  optInReplays: boolean;
  optInCommunity: boolean;
}

export interface ReplayMeta {
  lobbyId: string;
  round: number;
  config: Pick<GameConfig, 'center' | 'radiusM' | 'outline' | 'zones' | 'shrinkingEnabled' | 'shrinkIntervalS' | 'headStartS'>;
  players: { id: string; nickname: string; initialRole: Role }[];
  startedAt: number;
  endedAt: number | null;
  winner: Role | null;
}

export interface Replay extends ReplayMeta {
  samples: ReplaySample[];
}

export interface HostPreset {
  id: string;
  name: string;
  config: GameConfig;
}

export interface NewsItem {
  id: string;
  title: { he: string; en: string };
  body: { he: string; en: string };
  publishedAt: number;
}

export interface ServerInfo {
  mode: 'supabase' | 'local';
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export type Center = LatLng;
/** Average adult step, metres. */
export const STEP_M = 0.75;
