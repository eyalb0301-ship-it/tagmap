import type { Key, T } from '@/i18n';
import { STEP_M } from './contracts';

export const EARTH_M = 40_075_000;

export const stepsOf = (m: number) => (m > 0 && Number.isFinite(m) ? Math.round(m / STEP_M) : 0);
export const count = (n: number) => n.toLocaleString('en-US');

/** Always enough digits to see that something was added: one short walk is a few thousandths of a percent. */
export function earthPercent(m: number): string {
  const p = (m / EARTH_M) * 100;
  if (!(p > 0)) return '0%';
  // The marks keep "<" in front of the number in Hebrew too.
  if (p < 0.0001) return '\u2066<0.0001%\u2069';
  // Rounded down, so 100% means all the way round.
  const f = p < 0.1 ? 10_000 : p < 1 ? 1000 : 100;
  return `${Math.floor(p * f + 1e-9) / f}%`;
}

/** Close together at first, so the very first games already fill one. */
export const WALKS: [Key, number][] = [
  ['walk_1', 1000], ['walk_5', 5000], ['ms1', 14_000], ['walk_marathon', 42_195], ['ms2', 60_000], ['walk_100', 100_000], ['ms3', 420_000], ['ms4', 1_100_000],
  ['walk_quarter', EARTH_M / 4], ['walk_half', EARTH_M / 2], ['ms6', EARTH_M],
];

/** The shared journey of everyone who joined it. Rounded real-world distances, metres. */
export const JOURNEY: [Key, number][] = [
  ['ms1', 14_000], ['ms2', 60_000], ['ms3', 420_000], ['ms4', 1_100_000], ['ms6', EARTH_M], ['ms5', 46_000_000], ['ms7', 384_400_000],
];

export function nextGoal(goals: [Key, number][], m: number): { key: Key; from: number; at: number; part: number } | null {
  const i = goals.findIndex(([, d]) => d > m);
  if (i < 0) return null;
  const from = i ? goals[i - 1][1] : 0;
  return { key: goals[i][0], from, at: goals[i][1], part: (m - from) / (goals[i][1] - from) };
}
export const nextWalk = (m: number) => nextGoal(WALKS, m);

/** Full laps round the Earth. */
export const lapsOf = (m: number) => Math.floor(m / EARTH_M);
/** Kilometres with two decimals, for as long as those say something. */
export const km2 = (m: number) => (m / 1000).toLocaleString('en-US', m < 1_000_000 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });

export interface Walker {
  id: string;
  name: string;
  steps: number;
}
/** Most steps first. The crown goes to a clear leader only: nobody at zero, and nobody in a tie. */
export function rankSteps(rows: Walker[]): { rows: Walker[]; top: Walker | null } {
  const sorted = [...rows].sort((a, b) => b.steps - a.steps);
  const [a, b] = sorted;
  return { rows: sorted, top: a && a.steps > 0 && a.steps !== b?.steps ? a : null };
}

export const stepsText = (t: T, n: number) => t('stepsN', { n: count(n) });
