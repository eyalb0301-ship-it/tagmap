'use client';

import { MotionConfig } from 'framer-motion';
import { useEffect, type ReactNode } from 'react';
import { unlockAudio } from '@/lib/sound';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { useWalk } from '@/store/walk';
import { AppShell } from './AppShell';
import { listenForInstall } from './home/InstallCard';
import { Toaster } from './ui/Toaster';

export function Providers({ children }: { children: ReactNode }) {
  const lang = useSettings((s) => s.lang);
  useEffect(() => {
    void useSettings.persist.rehydrate();
    if (!useSettings.getState().since) useSettings.getState().set({ since: Date.now() });
    void useSession.persist.rehydrate();
    void useWalk.persist.rehydrate();
    listenForInstall();
    addEventListener('pointerdown', unlockAudio);
    addEventListener('keydown', unlockAudio);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(async () => {
        // Fetch the map engine ahead of time, so a bot game opens offline even if no map was ever shown.
        const slow = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        if (slow) return;
        // Requests made before the worker takes control would bypass its cache.
        const sw = navigator.serviceWorker;
        if (!sw.controller) await new Promise((done) => sw.addEventListener('controllerchange', done, { once: true }));
        await import('maplibre-gl');
      }).catch(() => {});
    }
    return () => {
      removeEventListener('pointerdown', unlockAudio);
      removeEventListener('keydown', unlockAudio);
    };
  }, []);
  useEffect(() => {
    // Runs with the default language first; wait for the stored one before touching the document.
    if (!useSettings.persist.hasHydrated()) return;
    const el = document.documentElement;
    el.lang = lang;
    el.dir = lang === 'he' ? 'rtl' : 'ltr';
    el.classList.remove('lang-pending');
  }, [lang]);
  useEffect(() => document.documentElement.classList.remove('lang-pending'), []);
  return (
    <MotionConfig reducedMotion="user">
      <AppShell>{children}</AppShell>
      <Toaster />
    </MotionConfig>
  );
}
