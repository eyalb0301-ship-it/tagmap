'use client';

import { ChevronDown, MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useT, type Key } from '@/i18n';
import { platform, type Platform } from '@/lib/platform';
import { toast } from '@/store/toasts';
import { Button } from './Button';
import { Sheet } from './Sheet';

type Access = 'unknown' | 'granted' | 'denied';
/** For this page load only: the browser, not us, remembers the permission. */
export const useLocationAccess = create<{ access: Access; open: boolean; dismissed: boolean }>(() => ({ access: 'unknown', open: false, dismissed: false }));
const set = useLocationAccess.setState;
const get = useLocationAccess.getState;
export const openLocationPrompt = () => set({ open: true });

const supported = () => window.isSecureContext && !!navigator.geolocation;
/** Older browsers cannot say, which gives undefined. */
const permission = async () => navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined);

/**
 * Explains, then asks, at the moment location is needed. Settles once the player allowed it or closed the sheet:
 * closing is a valid answer, and the lobby still offers the button. Needs a mounted <LocationPrompt />.
 */
export async function ensureLocation(): Promise<void> {
  if (!supported() || get().access === 'granted') return;
  const p = await permission();
  if (p?.state === 'granted') return set({ access: 'granted' });
  set({ open: true, access: p?.state === 'denied' ? 'denied' : get().access });
  await new Promise<void>((done) => {
    const off = useLocationAccess.subscribe((s) => {
      if (s.open) return;
      off();
      done();
    });
  });
}

/** Must run straight from the tap, so the browser shows its own permission question. */
function request(): Promise<Access> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'),
      // A missing signal is not a refusal. The lobby's GPS card reports signal problems.
      (e) => resolve(e.code === e.PERMISSION_DENIED ? 'denied' : 'granted'),
      { timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

const STEPS: Record<Platform, { name: Key; steps: Key }> = {
  ios: { name: 'locOnIos', steps: 'locStepsIos' },
  iosChrome: { name: 'locOnIosChrome', steps: 'locStepsIosChrome' },
  android: { name: 'locOnAndroid', steps: 'locStepsAndroid' },
  desktop: { name: 'locOnDesktop', steps: 'locStepsOther' },
};

/** `auto` opens it on arrival, for a player who came straight to the map. */
export function LocationPrompt({ auto = false }: { auto?: boolean }) {
  const { t } = useT();
  const { access, open } = useLocationAccess();
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<Platform>('desktop');
  useEffect(() => {
    if (!supported()) return;
    setMine(platform());
    let gone = false;
    let status: PermissionStatus | undefined;
    const read = () => {
      if (gone) return;
      // Unblocking it in the browser's menu closes the sheet by itself.
      if (status?.state === 'granted') set({ access: 'granted', open: false });
      else if (status?.state === 'denied') set({ access: 'denied' });
    };
    void permission().then((p) => {
      if (gone) return;
      status = p;
      read();
      status?.addEventListener('change', read);
      if (auto && get().access !== 'granted' && !get().dismissed) set({ open: true });
    });
    return () => {
      gone = true;
      status?.removeEventListener('change', read);
      set({ open: false });
    };
  }, [auto]);

  const denied = access === 'denied';
  const ask = async () => {
    setBusy(true);
    const r = await request();
    setBusy(false);
    // iPhones keep a refusal until the page loads again.
    if (r === 'denied' && denied && mine.startsWith('ios')) return location.reload();
    if (r === 'denied' && denied) toast(t('locStill'), 'bad');
    set({ access: r, open: r !== 'granted' && get().open });
  };
  const later = () => set({ open: false, dismissed: true });
  return (
    <Sheet open={open} onClose={later} title={t(denied ? 'locBlockedTitle' : 'locTitle')} note={t(denied ? 'locBlockedBody' : 'locBody')}>
      <div className="grid gap-2.5 pt-3">
        {denied && (
          <div className="mb-1 rounded-2xl bg-control p-4">
            <p role="status"><span className="block text-[0.8125rem] text-secondary">{t(STEPS[mine].name)}</span><span className="font-medium">{t(STEPS[mine].steps)}</span></p>
            <details className="group mt-2">
              <summary className="flex min-h-11 list-none items-center gap-1 text-[0.9375rem] font-medium text-secondary [&::-webkit-details-marker]:hidden">{t('locOther')}<ChevronDown size={18} className="transition-transform group-open:rotate-180" aria-hidden /></summary>
              <ul className="grid gap-3 pt-1 text-[0.9375rem]">
                {(Object.keys(STEPS) as Platform[]).filter((k) => k !== mine).map((k) => (
                  <li key={k}><span className="block text-[0.8125rem] text-secondary">{t(STEPS[k].name)}</span>{t(STEPS[k].steps)}</li>
                ))}
              </ul>
            </details>
          </div>
        )}
        <Button look="primary" size="lg" disabled={busy} onClick={ask}>
          <MapPin size={20} aria-hidden />{t(busy ? 'locBusy' : denied ? 'locRetry' : 'locAllow')}
        </Button>
        <Button look="plain" onClick={later}>{t('locLater')}</Button>
      </div>
    </Sheet>
  );
}
