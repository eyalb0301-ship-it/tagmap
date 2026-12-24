'use client';

import { Check, ChevronDown, Clock, Copy, Eye, LoaderCircle, LogOut, MapPin, RotateCw, Satellite, SlidersHorizontal, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useT, type Key } from '@/i18n';
import { device, type Device } from '@/lib/platform';
import { copyText } from '@/lib/share';
import { askLocation, canAsk, closeLocationPrompt, permission, refreshAccess, useLocationAccess, type Problem } from '@/store/location';
import { keepNewGame } from '@/store/newGame';
import { Button } from './Button';
import { Sheet } from './Sheet';

const PROBLEM: Record<Problem, Key> = { dismissed: 'locDismissed', signal: 'locSignal', timeout: 'locTimeout', silent: 'locSilent' };
/** Set just before a reload the player asked for, so the page picks up where it was. */
const RELOADED = 'tagmap-loc-reloaded';

const SITE: Record<Device['platform'], Key[]> = {
  ios: ['locIos1', 'locIos2', 'locIos3'],
  iosOther: ['locDev1', 'locDev2', 'locDev3'],
  android: ['locAnd1', 'locAnd2', 'locAnd3'],
  desktop: ['locDesk1', 'locDesk2', 'locDesk3'],
};
const DEVICE: Record<Device['platform'], Key[]> = {
  ios: ['locDev1', 'locDev2', 'locDev3'],
  iosOther: ['locDev1', 'locDev2', 'locDev3'],
  android: ['locSysAnd1', 'locSysAnd2', 'locSysAnd3'],
  desktop: ['locSysDesk1', 'locSysDesk2', 'locSysDesk3'],
};

/** `auto` opens it on arrival, for a player who came straight to the map. `link` is what to open in a real browser. */
export function LocationPrompt({ auto = false, link }: { auto?: boolean; link?: string }) {
  const { t } = useT();
  const { access, open, busy, problem, system, tries } = useLocationAccess();
  const [d, setD] = useState<Device | null>(null);
  useEffect(() => {
    const here = device();
    setD(here);
    if (!canAsk() && !here.inApp) return;
    let gone = false;
    let status: PermissionStatus | undefined;
    const look = () => void refreshAccess('look');
    const back = () => document.visibilityState === 'visible' && void refreshAccess('return');
    void permission().then(async (p) => {
      if (gone) return;
      status = p;
      status?.addEventListener('change', look);
      await refreshAccess('look');
      if (gone) return;
      let reloaded = false;
      try {
        reloaded = sessionStorage.getItem(RELOADED) !== null;
        sessionStorage.removeItem(RELOADED);
      } catch { /* private mode */ }
      const s = useLocationAccess.getState();
      if (s.access === 'granted') return;
      if (reloaded) {
        useLocationAccess.setState({ open: true });
        askLocation(false);
      } else if (auto && !s.dismissed) useLocationAccess.setState({ open: true });
    });
    document.addEventListener('visibilitychange', back);
    // The browser's own site menu does not hide the page, it only takes the focus.
    addEventListener('focus', look);
    return () => {
      gone = true;
      status?.removeEventListener('change', look);
      document.removeEventListener('visibilitychange', back);
      removeEventListener('focus', look);
      useLocationAccess.setState({ open: false });
    };
  }, [auto]);

  if (!d) return null;
  const denied = access === 'denied';
  const found = problem === 'signal' || problem === 'timeout';
  const reload = () => {
    if (location.pathname === '/create') keepNewGame();
    try {
      sessionStorage.setItem(RELOADED, '1');
    } catch { /* private mode */ }
    location.reload();
  };
  const real = d.platform === 'android' ? 'Chrome' : d.platform === 'desktop' ? 'Chrome / Safari' : 'Safari';
  const inApp = d.inApp && !found;
  return (
    <Sheet
      open={open} onClose={closeLocationPrompt}
      title={inApp ? t('locInAppTitle', { app: real }) : t(denied ? 'locBlockedTitle' : 'locTitle')}
      note={inApp ? t('locInAppBody') : t(denied ? 'locBlockedBody' : 'locBody')}
      footer={
        <div className="grid gap-2 px-5 pt-3">
          {/* The browser is asked inside the tap itself, with nothing before it. */}
        <Button look={inApp ? 'control' : 'primary'} size="lg" disabled={busy} aria-busy={busy} onClick={() => askLocation()}>
          {busy ? <LoaderCircle size={20} className="animate-spin" aria-hidden /> : <MapPin size={20} aria-hidden />}
          {t(busy ? (denied || found ? 'locBusy' : 'locAnswer') : inApp ? 'locHere' : denied || problem ? 'locRetry' : 'locAllow')}
        </Button>
        {!inApp && denied && d.webkit && tries > 0 && <Button size="lg" onClick={reload}><RotateCw size={19} aria-hidden />{t('locReload')}</Button>}
        <Button look="plain" onClick={closeLocationPrompt}>{t(found ? 'locGoOn' : 'locLater')}</Button>
        </div>
      }
    >
      <div className="grid gap-2.5 pt-3 pb-4">
        {inApp ? <OpenElsewhere link={link ?? location.href} app={real} /> : denied ? <Steps d={d} system={system} /> : !problem && <Why />}
        <div role="status" className="empty:hidden">
          {!busy && problem && (
            <p className="mb-1 flex items-start gap-2.5 rounded-2xl bg-control p-4 font-medium text-warning">
              {problem === 'signal' ? <Satellite size={20} className="mt-0.5 shrink-0" aria-hidden /> : <TriangleAlert size={20} className="mt-0.5 shrink-0" aria-hidden />}{t(PROBLEM[problem])}
            </p>
          )}
          {!busy && !problem && denied && tries > 0 && <p className="mb-1 px-1 font-medium text-warning">{t('locStill')}</p>}
        </div>
      </div>
    </Sheet>
  );
}

const WHY: [LucideIcon, Key, Key][] = [[Clock, 'locWhen', 'locWhenBody'], [Eye, 'locWho', 'locWhoBody'], [LogOut, 'locStop', 'locStopBody']];

/** Read before the browser asks, because its own question explains nothing. */
function Why() {
  const { t } = useT();
  return (
    <dl className="mb-1 grid gap-3.5 rounded-2xl bg-control p-4">
      {WHY.map(([Icon, title, body]) => (
        <div key={title} className="grid grid-cols-[1.5rem_1fr] gap-x-3">
          <dt className="contents"><Icon size={20} aria-hidden className="mt-0.5 text-hider" /><span className="font-semibold">{t(title)}</span></dt>
          <dd className="col-start-2 text-[0.9375rem] text-secondary">{t(body)}</dd>
        </div>
      ))}
    </dl>
  );
}

function List({ keys, app }: { keys: Key[]; app: string }) {
  const { t } = useT();
  return (
    <ol className="grid gap-2.5">
      {keys.map((k, i) => (
        <li key={k} className="flex items-start gap-3">
          <span aria-hidden className="num grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[0.875rem] font-bold text-ink">{i + 1}</span>
          <span className="font-medium">{t(k, { app })}</span>
        </li>
      ))}
    </ol>
  );
}

function Steps({ d, system }: { d: Device; system: boolean }) {
  const { t } = useT();
  // From the home screen there is no address bar, and on other iPhone browsers the switch is in the device settings.
  const onDevice = system || d.installed || d.platform === 'iosOther';
  return (
    <div className="mb-1 grid gap-4 rounded-2xl bg-control p-4">
      {!onDevice && (
        <div aria-hidden dir="ltr" className="flex h-11 items-center gap-2.5 rounded-full bg-canvas px-2 text-[0.9375rem] text-secondary">
          <span className="grid h-8 min-w-8 place-items-center rounded-full bg-primary px-2 font-semibold text-ink ring-4 ring-primary/25">{d.platform === 'ios' ? <span className="text-[0.875rem]">a<span className="text-[1.0625rem]">A</span></span> : <SlidersHorizontal size={17} />}</span>
          <span className="truncate">{location.host}</span>
        </div>
      )}
      <List keys={(onDevice ? DEVICE : SITE)[d.platform]} app={d.installed ? 'TagMap' : d.browser} />
      {!onDevice && (
        <details className="group">
          <summary className="flex min-h-11 list-none items-center gap-1 text-[0.9375rem] font-medium text-secondary [&::-webkit-details-marker]:hidden">{t('locAlso')}<ChevronDown size={18} className="transition-transform group-open:rotate-180" aria-hidden /></summary>
          <div className="pt-1"><List keys={DEVICE[d.platform]} app={d.browser} /></div>
        </details>
      )}
    </div>
  );
}

function OpenElsewhere({ link, app }: { link: string; app: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <div className="mb-1 grid gap-3 rounded-2xl bg-control p-4">
        <List keys={['locApp1', 'locApp2', 'locApp3']} app={app} />
        <p dir="ltr" className="rounded-xl bg-canvas px-3 py-2.5 text-[0.9375rem] break-all text-secondary select-all">{link}</p>
      </div>
      <Button look="primary" size="lg" onClick={() => void copyText(link).then(setCopied)}>
        {copied ? <Check size={20} aria-hidden /> : <Copy size={19} aria-hidden />}<span role="status">{t(copied ? 'copied' : copied === false ? 'locCopyFail' : 'copyLink')}</span>
      </Button>
    </>
  );
}
