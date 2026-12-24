import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { whenReady } from './ready';
import { stored } from './safeStorage';

/** Local calendar day. */
const today = () => new Date().toLocaleDateString('en-CA');

interface Walk {
  totalM: number;
  games: number;
  day: { date: string; m: number };
  /** Distance already counted per recent round, so a refresh or a second visit adds only what is new. */
  rounds: { key: string; m: number }[];
  /** Whether this player's distance is added to the shared journey. Null until the profile has been seen. */
  joined: boolean | null;
  record: (key: string, m: number) => void;
  /** Catches up with the profile, for someone who also played on another phone. */
  adopt: (p: { totalDistanceM: number; totalGames: number; optInCommunity: boolean }) => void;
  wipe: () => void;
}
const EMPTY = { totalM: 0, games: 0, day: { date: '', m: 0 }, rounds: [], joined: null };

/** Everything this player walked in real rounds. Kept on this device. */
export const useWalk = create<Walk>()(
  persist(
    (set) => ({
      ...EMPTY,
      record: (key, m) => set((s) => {
        const old = s.rounds.find((r) => r.key === key);
        const more = m - (old?.m ?? 0);
        if (!(more > 0) || !Number.isFinite(more)) return s;
        const date = today();
        return {
          totalM: s.totalM + more,
          games: s.games + (old ? 0 : 1),
          day: { date, m: (s.day.date === date ? s.day.m : 0) + more },
          rounds: [{ key, m }, ...s.rounds.filter((r) => r.key !== key)].slice(0, 12),
        };
      }),
      adopt: (p) => set((s) => ({ joined: p.optInCommunity, totalM: Math.max(s.totalM, p.totalDistanceM), games: Math.max(s.games, p.totalGames) })),
      wipe: () => set(EMPTY),
    }),
    { name: 'tagmap.walk', storage: stored(), skipHydration: true, partialize: ({ totalM, games, day, rounds, joined }) => ({ totalM, games, day, rounds, joined }) },
  ),
);

export const onWalkReady = (fn: () => void): (() => void) => whenReady(useWalk, fn);
export const walkedToday = (day: Walk['day']) => (day.date === today() ? day.m : 0);
