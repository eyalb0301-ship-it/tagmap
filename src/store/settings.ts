import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Lang } from '@/i18n/dict';
import { stored } from './safeStorage';

export const SETTINGS_KEY = 'tagmap.settings';

interface Settings {
  lang: Lang;
  sound: boolean;
  vibration: boolean;
  chatMuted: boolean;
  newsReminder: boolean;
  newsRead: string[];
  installDismissed: boolean;
  /** Has been in a game. The install card waits for this. */
  played: boolean;
  /** First visit, in ms. Older news never raises the badge. */
  since: number;
  set: (p: Partial<Omit<Settings, 'set'>>) => void;
}

/** Hydrated after mount (see Providers), so server and first client render agree on Hebrew. */
export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      lang: 'he', sound: true, vibration: true, chatMuted: false, newsReminder: false, newsRead: [], installDismissed: false, played: false, since: 0,
      set: (p) => set(p),
    }),
    { name: SETTINGS_KEY, storage: stored(), skipHydration: true, partialize: ({ set: _, ...s }) => s },
  ),
);
