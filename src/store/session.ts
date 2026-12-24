import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { whenReady } from './ready';
import type { Replay } from '@/lib/contracts';
import { stored } from './safeStorage';

const DAY = 24 * 3600 * 1000;

interface Session {
  nickname: string;
  /** Result of the age check. The date itself is never kept. */
  age: { ok: boolean; minAge: number; at: number } | null;
  lastLobby: string | null;
  demoReplays: Replay[];
  set: (p: Partial<Pick<Session, 'nickname' | 'age' | 'lastLobby'>>) => void;
  addDemoReplay: (r: Replay) => void;
  removeDemoReplay: (id: string) => void;
  eraseDemoRoute: (id: string, userId: string) => void;
  wipe: () => void;
}

export const useSession = create<Session>()(
  persist(
    (set) => ({
      nickname: '', age: null, lastLobby: null, demoReplays: [],
      set: (p) => set(p),
      // Bot rounds follow the same rule as real ones: gone after a day. Three at most, to stay inside browser storage limits.
      addDemoReplay: (r) => set((s) => ({ demoReplays: [r, ...s.demoReplays.filter((x) => (x.endedAt ?? 0) > Date.now() - DAY)].slice(0, 3) })),
      removeDemoReplay: (id) => set((s) => ({ demoReplays: s.demoReplays.filter((r) => r.lobbyId !== id) })),
      eraseDemoRoute: (id, userId) => set((s) => ({
        demoReplays: s.demoReplays.map((r) => (r.lobbyId === id ? { ...r, samples: r.samples.filter((x) => x.userId !== userId) } : r)),
      })),
      wipe: () => set({ nickname: '', age: null, lastLobby: null, demoReplays: [] }),
    }),
    { name: 'tagmap.session', storage: stored(), skipHydration: true, partialize: ({ nickname, age, lastLobby, demoReplays }) => ({ nickname, age, lastLobby, demoReplays }) },
  ),
);

/** Under-age results are remembered for a day, so the form cannot simply be retried with another date. */
export const isAgeBlocked = (age: Session['age']) => age !== null && !age.ok && Date.now() - age.at < DAY;

/** Calls back once the stored session has been read. A page's own effects run before the provider loads it. */
export const onSessionReady = (fn: () => void) => whenReady(useSession, fn);
