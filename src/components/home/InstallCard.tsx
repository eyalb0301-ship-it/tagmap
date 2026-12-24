'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useT } from '@/i18n';
import { platform } from '@/lib/platform';
import { useSettings } from '@/store/settings';
import { Button } from '../ui/Button';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

/** The browser offers this once, soon after loading, so it is caught on any page and kept for the settings. */
const useOffer = create<{ event: InstallEvent | null }>(() => ({ event: null }));
let listening = false;
export function listenForInstall() {
  if (listening) return;
  listening = true;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    useOffer.setState({ event: e as InstallEvent });
  });
}

/** Android gets the native prompt; iOS has none, so it gets the two steps spelled out. */
export function InstallCard() {
  const { t } = useT();
  const { installDismissed, played, set } = useSettings();
  const event = useOffer((s) => s.event);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    if (matchMedia('(display-mode: standalone)').matches) return;
    setIos(platform() === 'ios');
  }, []);
  // Nobody installs a game they have not tried.
  if (installDismissed || !played || (!event && !ios)) return null;
  return (
    <aside className="card flex items-center gap-3 py-3 ps-4 pe-2">
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] font-semibold">{t('installTitle')}</p>
        <p className="text-[0.875rem] text-secondary">{t(ios ? 'installIos' : 'installBody')}</p>
      </div>
      {event && <Button size="sm" look="primary" onClick={() => void event.prompt().then(() => useOffer.setState({ event: null }))}>{t('installCta')}</Button>}
      <button type="button" aria-label={t('close')} onClick={() => set({ installDismissed: true })} className="grid size-11 shrink-0 place-items-center text-secondary"><X size={18} /></button>
    </aside>
  );
}
