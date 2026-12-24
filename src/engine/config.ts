import { z } from 'zod';
import { CHAT_MAX, QUICK } from './chat';
import type { GameConfig, GameMode, LatLng, PowerupType, Role } from './types';

/** Numbers the host does not edit. Demo rounds run on a faster clock so every mechanic shows up in minutes. */
export interface Tuning {
  revealCooldownS: number;
  revealRadiusM: number;
  /** Hider sits between these fractions of the radius away from the circle's centre. */
  revealOffsetMin: number;
  revealOffsetMax: number;
  revealLifeS: number;
  freezeCooldownS: number;
  freezeWarnS: number;
  freezeHoldS: number;
  freezeMoveToleranceM: number;
  freezeExposeS: number;
  /** Sanity limit on a catch: a tag is physical, GPS is not exact. */
  catchRangeM: number;
  catchRetryS: number;
  runStartMps: number;
  runStopMps: number;
  staminaDrainPerS: number;
  staminaRegenPerS: number;
  lowStamina: number;
  footprintSpacingM: number;
  footprintLifeS: number;
  missionFirstS: number;
  missionGapS: number;
  missionRadiusM: number;
  missionHoldS: number;
  missionLeaveGraceS: number;
  penaltyS: number;
  dropIntervalS: number;
  dropMax: number;
  pickupRadiusM: number;
  inventoryMax: number;
  flareS: number;
  flareRadiusM: number;
  flareRangeM: number;
  outsideGraceS: number;
  replaySampleS: number;
  /** Simulated eyesight. 0 in real games, where players have real eyes. */
  sightRangeM: number;
  /** Demo only: how much closer you must be to notice someone standing still. */
  stillSightFactor: number;
}

const LIVE: Tuning = {
  revealCooldownS: 90,
  revealRadiusM: 60,
  revealOffsetMin: 0.3,
  revealOffsetMax: 0.85,
  revealLifeS: 120,
  freezeCooldownS: 120,
  freezeWarnS: 5,
  freezeHoldS: 20,
  freezeMoveToleranceM: 15,
  freezeExposeS: 10,
  catchRangeM: 60,
  catchRetryS: 8,
  runStartMps: 2.4,
  runStopMps: 1.9,
  staminaDrainPerS: 2.5,
  staminaRegenPerS: 1.6,
  lowStamina: 30,
  footprintSpacingM: 9,
  footprintLifeS: 90,
  missionFirstS: 60,
  missionGapS: 120,
  missionRadiusM: 25,
  missionHoldS: 30,
  missionLeaveGraceS: 5,
  penaltyS: 60,
  dropIntervalS: 75,
  dropMax: 4,
  pickupRadiusM: 15,
  inventoryMax: 4,
  flareS: 20,
  flareRadiusM: 55,
  flareRangeM: 150,
  outsideGraceS: 20,
  replaySampleS: 4,
  sightRangeM: 0,
  stillSightFactor: 1,
};

const DEMO: Tuning = {
  ...LIVE,
  revealCooldownS: 50,
  revealRadiusM: 45,
  revealLifeS: 60,
  freezeCooldownS: 90,
  freezeHoldS: 8,
  freezeMoveToleranceM: 6,
  catchRangeM: 9,
  catchRetryS: 2,
  missionFirstS: 25,
  missionGapS: 45,
  missionRadiusM: 18,
  missionHoldS: 15,
  dropIntervalS: 35,
  outsideGraceS: 10,
  replaySampleS: 2,
  sightRangeM: 32,
  stillSightFactor: 0.33,
};

export const tuningFor = (mode: GameMode): Tuning => (mode === 'demo' ? DEMO : LIVE);

export const POWERUP_ROLES: Record<PowerupType, Role[]> = {
  // Showed hiders the seekers. Hiders now see only themselves, so nobody gets one any more.
  lookout: [],
  ward: ['hider'],
  fake_footprints: ['hider'],
  reveal_boost: ['seeker'],
  flare: ['seeker'],
};

export const POWERUP_TYPES = (Object.keys(POWERUP_ROLES) as PowerupType[]).filter((t) => POWERUP_ROLES[t].length);
export const powerupsForRole = (role: Role) => POWERUP_TYPES.filter((t) => POWERUP_ROLES[t].includes(role));

export type PresetId = 'quick_park' | 'standard' | 'hardcore';
type PresetValues = Omit<GameConfig, 'center' | 'zones' | 'presetName' | 'maxPlayers'>;

export const PRESETS: Record<PresetId, PresetValues> = {
  quick_park: {
    radiusM: 200, shrinkingEnabled: false, shrinkIntervalS: 240, headStartS: 120, durationS: 20 * 60,
    missionsEnabled: true, powerupsEnabled: true, freezeRangeM: 40,
  },
  standard: {
    radiusM: 400, shrinkingEnabled: false, shrinkIntervalS: 300, headStartS: 180, durationS: 30 * 60,
    missionsEnabled: true, powerupsEnabled: true, freezeRangeM: 50,
  },
  hardcore: {
    radiusM: 600, shrinkingEnabled: true, shrinkIntervalS: 300, headStartS: 300, durationS: 50 * 60,
    missionsEnabled: true, powerupsEnabled: true, freezeRangeM: 60,
  },
};

/** Round lengths to choose from, in minutes. */
export const DURATIONS = [10, 20, 30, 40, 50, 60, 70];

export const LIMITS = {
  radiusM: [80, 2000], shrinkIntervalS: [60, 900], headStartS: [30, 600], durationS: [600, 4200],
  freezeRangeM: [30, 80], maxPlayers: [2, 30],
} as const;

/** Ganei Tal, the village next to Gedera. */
export const DEFAULT_CENTER: LatLng = { lat: 31.78869, lng: 34.79119 };

/** The village's built-up edge, as OpenStreetMap draws it. */
export const GANEI_TAL = {
  radiusM: 640,
  outline: [
    [31.78735, 34.79644], [31.78485, 34.79583], [31.78474, 34.79503], [31.78473, 34.79478], [31.78489, 34.79378],
    [31.78498, 34.79361], [31.78506, 34.79355], [31.78516, 34.79352], [31.78563, 34.79363], [31.78581, 34.79360],
    [31.78590, 34.79346], [31.78597, 34.79300], [31.78601, 34.79290], [31.78612, 34.79283], [31.78636, 34.79280],
    [31.78641, 34.79275], [31.78644, 34.79267], [31.78714, 34.78908], [31.78700, 34.78896], [31.78636, 34.78878],
    [31.78627, 34.78869], [31.78625, 34.78855], [31.78660, 34.78671], [31.78668, 34.78657], [31.78680, 34.78651],
    [31.79108, 34.78766], [31.79123, 34.78775], [31.79128, 34.78786], [31.79127, 34.78803], [31.79001, 34.79446],
    [31.79006, 34.79461], [31.79017, 34.79469], [31.79155, 34.79503], [31.79167, 34.79512], [31.79169, 34.79531],
    [31.79138, 34.79705], [31.79132, 34.79717], [31.79117, 34.79728], [31.79096, 34.79729],
  ].map(([lat, lng]): LatLng => ({ lat, lng })),
};

export function defaultConfig(center: LatLng = DEFAULT_CENTER, preset: PresetId = 'quick_park'): GameConfig {
  return { ...PRESETS[preset], presetName: preset, center, zones: [], maxPlayers: 10 };
}

/** What a new game starts from: the whole village, with the regular rules. */
export const villageConfig = (): GameConfig => ({ ...defaultConfig(DEFAULT_CENTER, 'standard'), ...GANEI_TAL });

const latLng = z.object({ lat: z.number().min(-85).max(85), lng: z.number().min(-180).max(180) });
const int = ([lo, hi]: readonly [number, number]) => z.number().int().min(lo).max(hi);
const zoneBase = { id: z.string().max(40), label: z.string().trim().max(40) };

export const zoneSchema = z.discriminatedUnion('kind', [
  z.object({ ...zoneBase, kind: z.literal('circle'), center: latLng, radiusM: z.number().min(5).max(500) }),
  z.object({ ...zoneBase, kind: z.literal('polygon'), points: z.array(latLng).min(3).max(40) }),
]);

export const configSchema = z.object({
  presetName: z.string().trim().max(40),
  center: latLng,
  radiusM: int(LIMITS.radiusM),
  outline: z.array(latLng).min(3).max(200).optional(),
  shrinkingEnabled: z.boolean(),
  shrinkIntervalS: int(LIMITS.shrinkIntervalS),
  headStartS: int(LIMITS.headStartS),
  durationS: int(LIMITS.durationS),
  missionsEnabled: z.boolean(),
  powerupsEnabled: z.boolean(),
  maxPlayers: int(LIMITS.maxPlayers),
  freezeRangeM: int(LIMITS.freezeRangeM),
  zones: z.array(zoneSchema).max(12),
});

/** Settings that are each allowed but do not work together, or null. */
export const configIssue = (c: GameConfig): 'shrink_late' | 'invalid' | null =>
  !configSchema.safeParse(c).success ? 'invalid' : c.shrinkingEnabled && c.shrinkIntervalS >= c.durationS ? 'shrink_late' : null;

export const nicknameSchema = z.string().trim().min(2).max(20).regex(/^[^<>]*$/);

export const positionSchema = latLng.extend({
  accuracy: z.number().min(0).max(100000),
  speed: z.number().min(0).max(100).nullable(),
  at: z.number(),
});

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('reveal') }),
  z.object({ type: z.literal('freeze') }),
  z.object({ type: z.literal('catch'), targetId: z.string().max(64) }),
  z.object({ type: z.literal('use_powerup'), powerupId: z.string().max(64), target: latLng.optional() }),
  z.object({ type: z.literal('set_role'), userId: z.string().max(64), role: z.enum(['hider', 'seeker']) }),
  z.object({ type: z.literal('auto_balance') }),
  z.object({ type: z.literal('kick'), userId: z.string().max(64) }),
  z.object({ type: z.literal('configure'), config: configSchema }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('end') }),
  z.object({ type: z.literal('rematch') }),
  z.object({ type: z.literal('chat'), text: z.string().max(CHAT_MAX) }),
  z.object({ type: z.literal('chat_quick'), quick: z.enum(QUICK) }),
  z.object({ type: z.literal('leave') }),
]);
