/** Shared game types. Everything here is plain JSON so a game can live in memory, Postgres or the browser. */

export type Role = 'hider' | 'seeker';
export type LobbyStatus = 'setup' | 'head_start' | 'active' | 'ended';
export type PowerupType = 'lookout' | 'ward' | 'reveal_boost' | 'fake_footprints' | 'flare';
export type MissionStatus = 'pending' | 'holding' | 'completed' | 'failed';
export type GameMode = 'live' | 'demo';
export type EndReason = 'time' | 'all_caught' | 'no_hiders' | 'no_seekers' | 'host_ended';

export interface LatLng {
  lat: number;
  lng: number;
}

export type ForbiddenZone =
  | { id: string; label: string; kind: 'circle'; center: LatLng; radiusM: number }
  | { id: string; label: string; kind: 'polygon'; points: LatLng[] };

/** What the host can change. */
export interface GameConfig {
  presetName: string;
  center: LatLng;
  /** With an outline, the distance from the centre to its farthest corner. */
  radiusM: number;
  /** Real shape of the play area. Without one it is a circle. */
  outline?: LatLng[];
  shrinkingEnabled: boolean;
  shrinkIntervalS: number;
  headStartS: number;
  durationS: number;
  missionsEnabled: boolean;
  powerupsEnabled: boolean;
  maxPlayers: number;
  freezeRangeM: number;
  zones: ForbiddenZone[];
}

export interface PlayerStats {
  distanceM: number;
  timeHiderS: number;
  timeSeekerS: number;
  catches: number;
  missions: number;
  powerupsUsed: number;
  drops: number;
}

export interface FreezeState {
  startedAt: number;
  /** Until this moment the hider may still run for cover. */
  warnUntil: number;
  frozenUntil: number;
  /** Where the hider stood when the freeze locked in. */
  anchor: LatLng | null;
  moved: boolean;
}

export interface Player {
  id: string;
  nickname: string;
  role: Role;
  /** Role at the start of the round; restored on rematch. */
  initialRole: Role;
  /** A seeker by chance, for this round only. */
  drawn?: boolean;
  /** Last heard from with the game open on the screen. */
  activeAt?: number;
  /** The seekers were told that this hider's phone went silent. */
  gone?: boolean;
  goneToldAt?: number;
  isBot: boolean;
  joinedAt: number;
  lastSeenAt: number;
  isCaught: boolean;
  caughtAt: number | null;
  caughtBy: string | null;
  stamina: number;
  isRunning: boolean;
  wardActive: boolean;
  freeze: FreezeState | null;
  /** Seekers see this player's live position until then (moved while frozen). */
  exposedUntil: number;
  outsideSince: number | null;
  zoneId: string | null;
  lastPrintAt: LatLng | null;
  lastSampleAt: number;
  catchBlockedUntil: number;
  lowStaminaWarned: boolean;
  stats: PlayerStats;
}

export interface PlayerLocation extends LatLng {
  accuracy: number;
  /** Smoothed speed, m/s. */
  speed: number;
  heading: number | null;
  at: number;
  /** Where the last counted stretch of walking ended. */
  from?: LatLng;
}

export interface RevealClue {
  id: string;
  triggeredBy: string;
  targetUserId: string;
  /** Centre of the circle. Deliberately NOT where the hider is. */
  center: LatLng;
  radiusM: number;
  createdAt: number;
  expiresAt: number;
}

export interface Footprint extends LatLng {
  id: string;
  userId: string;
  heading: number;
  isFake: boolean;
  createdAt: number;
  expiresAt: number;
}

export interface Mission {
  id: string;
  center: LatLng;
  radiusM: number;
  createdAt: number;
  deadlineAt: number;
  holdS: number;
  holderId: string | null;
  startedHoldingAt: number | null;
  /** Set while nobody is inside, to absorb short GPS dropouts. */
  emptySince: number | null;
  status: MissionStatus;
  endedAt: number | null;
}

export interface SupplyDrop extends LatLng {
  id: string;
  type: PowerupType;
  createdAt: number;
}

export interface PlayerPowerup {
  id: string;
  userId: string;
  type: PowerupType;
  acquiredAt: number;
  usedAt: number | null;
}

export interface Flare extends LatLng {
  id: string;
  userId: string;
  team: Role;
  radiusM: number;
  createdAt: number;
  expiresAt: number;
}

export interface DecoyTrail {
  userId: string;
  start: LatLng;
  heading: number;
  nextIndex: number;
  nextAt: number;
}

export type GameEventType =
  | 'round_started'
  | 'hunt_started'
  | 'catch'
  | 'reveal'
  | 'freeze_used'
  | 'freeze_warning'
  | 'frozen'
  | 'freeze_over'
  | 'freeze_moved'
  | 'ward_blocked'
  | 'low_stamina'
  | 'mission_started'
  | 'mission_holding'
  | 'mission_completed'
  | 'mission_failed'
  | 'penalty_over'
  | 'drop_spawned'
  | 'pickup'
  | 'powerup_used'
  | 'lookout_spotted'
  | 'flare'
  | 'shrink_warning'
  | 'outside'
  | 'outside_exposed'
  | 'zone_entered'
  | 'player_left'
  | 'hider_gone'
  | 'hider_back'
  | 'was_gone'
  | 'round_ended';

export interface GameEvent {
  id: number;
  at: number;
  type: GameEventType;
  /** Who may see it: everyone, one team, or specific user ids. */
  audience: 'all' | Role | string[];
  data: { userId?: string; name?: string; targetId?: string; target?: string; count?: number; powerup?: PowerupType; winner?: Role; label?: string };
}

export type QuickMessage = 'coming' | 'careful' | 'spotted' | 'wait' | 'where';

/** Quick messages and notices are stored as codes, so everyone reads them in their own language. */
export type ChatNote = { id: number; at: number } & (
  | { kind: 'text'; userId: string; name: string; role: Role; text: string }
  | { kind: 'quick'; userId: string; name: string; role: Role; quick: QuickMessage }
  | { kind: 'system'; what: 'joined' | 'left' | 'host' | 'started' | 'caught' | 'ended'; name?: string; target?: string; winner?: Role }
);

export interface ReplaySample {
  userId: string;
  lat: number;
  lng: number;
  role: Role;
  /** null = plain movement sample. */
  event: 'reveal' | 'footprint' | 'catch' | 'freeze' | 'flare' | 'mission_completed' | 'mission_failed' | 'pickup' | null;
  radiusM?: number;
  at: number;
}

export interface SummaryRow extends PlayerStats {
  id: string;
  nickname: string;
  initialRole: Role;
  isCaught: boolean;
  caughtAt: number | null;
  isBot: boolean;
}

export interface GameState {
  id: string;
  code: string;
  mode: GameMode;
  hostId: string;
  status: LobbyStatus;
  round: number;
  config: GameConfig;
  createdAt: number;
  startedAt: number | null;
  huntStartsAt: number | null;
  endsAt: number | null;
  endedAt: number | null;
  winner: Role | null;
  endReason: EndReason | null;
  players: Player[];
  locations: Record<string, PlayerLocation>;
  reveals: RevealClue[];
  footprints: Footprint[];
  missions: Mission[];
  drops: SupplyDrop[];
  powerups: PlayerPowerup[];
  flares: Flare[];
  decoys: DecoyTrail[];
  revealReadyAt: number;
  freezeReadyAt: number;
  revealBoosts: number;
  penaltyUntil: number;
  nextMissionAt: number;
  nextDropAt: number;
  shrinkStage: number;
  lastTickAt: number;
  events: GameEvent[];
  nextEventId: number;
  /** Missing in games that began before there was a chat. */
  chat?: ChatNote[];
  chatSeq?: number;
  /** Who started this round. Fixed at kick-off, so leaving early does not erase you from the replay. */
  roster: { id: string; nickname: string; initialRole: Role }[];
  /** Frozen when the round ends. */
  summary: SummaryRow[] | null;
  /** Replay rows waiting to be persisted. Drained by whoever stores the game. */
  outbox: ReplaySample[];
}

export type GameAction =
  | { type: 'reveal' }
  | { type: 'freeze' }
  | { type: 'catch'; targetId: string }
  | { type: 'use_powerup'; powerupId: string; target?: LatLng }
  | { type: 'set_role'; userId: string; role: Role }
  | { type: 'auto_balance' }
  | { type: 'kick'; userId: string }
  | { type: 'configure'; config: GameConfig }
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'rematch' }
  | { type: 'chat'; text: string }
  | { type: 'chat_quick'; quick: QuickMessage }
  | { type: 'leave' };

export interface PositionFix extends LatLng {
  accuracy: number;
  /** Speed reported by the device, if any. */
  speed: number | null;
  at: number;
}

export type GameErrorCode =
  | 'not_host'
  | 'not_member'
  | 'not_seeker'
  | 'wrong_status'
  | 'cooldown'
  | 'too_far'
  | 'not_catchable'
  | 'no_powerup'
  | 'wrong_role'
  | 'flare_range'
  | 'lobby_full'
  | 'need_both_teams'
  | 'already_started'
  | 'chat_empty'
  | 'chat_fast';

export class GameError extends Error {
  constructor(public code: GameErrorCode) {
    super(code);
  }
}
