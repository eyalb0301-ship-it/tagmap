'use client';

import { MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useT, type Key } from '@/i18n';
import { Button } from './Button';
import { Sheet } from './Sheet';

type Access = 'unknown' | 'granted' | 'denied';
/** For this page load only: the browser, not us, remembers the permission. */
export const useLocationAccess = create<{ access: Access; open: boolean; dismissed: boolean }>(() => ({ access: 'unknown', open: false, dismissed: false }));
const set = useLocationAccess.setState;
export const openLocationPrompt = () => set({ open: true });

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

function stepsKey(): Key {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return /CriOS/.test(ua) ? 'locStepsIosChrome' : 'locStepsIos';
  return /Android/.test(ua) ? 'locStepsAndroid' : 'locStepsOther';
}

/**
 * Pops up until location is allowed. "Not now" holds until the next page load,
 * except where `insist` is set: nobody can play without location.
 */
export function LocationPrompt({ insist = false }: { insist?: boolean }) {
  const { t } = useT();
  const { access, open } = useLocationAccess();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!window.isSecureContext || !navigator.geolocation) return;
    let gone = false;
    let status: PermissionStatus | undefined;
    const read = () => {
      if (gone) return;
      const s = useLocationAccess.getState();
      if (status?.state === 'granted') set({ access: 'granted', open: false });
      else if (status?.state === 'denied') set({ access: 'denied', open: insist || !s.dismissed });
      else if (s.access !== 'granted') set({ open: insist || !s.dismissed });
    };
    void (async () => {
      // Older browsers cannot say, so they are asked.
      status = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined);
      read();
      if (!gone) status?.addEventListener('change', read);
    })();
    return () => {
      gone = true;
      status?.removeEventListener('change', read);
      set({ open: false });
    };
  }, [insist]);

  const denied = access === 'denied';
  const allow = async () => {
    setBusy(true);
    const r = await request();
    setBusy(false);
    set({ access: r, open: r !== 'granted' });
  };
  return (
    <Sheet open={open} onClose={() => set({ open: false, dismissed: true })} title={t(denied ? 'locBlockedTitle' : 'locTitle')} note={t(denied ? 'locBlockedBody' : 'locBody')}>
      <div className="grid gap-2.5 pt-3">
        {denied && <p role="status" className="mb-1 rounded-2xl bg-control p-4 font-medium">{t(stepsKey())}</p>}
        {/* Browsers keep a refusal until the page is loaded again. */}
        <Button look="primary" size="lg" disabled={busy} onClick={denied ? () => location.reload() : allow}>
          <MapPin size={20} aria-hidden />{t(busy ? 'locBusy' : denied ? 'locRetry' : 'locAllow')}
        </Button>
        <Button look="plain" onClick={() => set({ open: false, dismissed: true })}>{t('locLater')}</Button>
      </div>
    </Sheet>
  );
}
