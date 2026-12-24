'use client';

import { Keyboard, ScanLine } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { PlayerView } from '@/engine';
import { useT } from '@/i18n';
import { api, ApiFailure } from '@/lib/api';
import { buzz } from '@/lib/sound';
import { useSession } from '@/store/session';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { Gate } from './Gate';

const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
/** Accepts an invite link or a bare code. */
export function codeFrom(text: string): string | null {
  const m = /(?:\/j\/|[?&]code=)([A-Za-z0-9]{6})\b/.exec(text) ?? /^\s*([A-Za-z0-9]{6})\s*$/.exec(text);
  return m ? m[1].toUpperCase() : null;
}

export function JoinScreen() {
  const { t } = useT();
  const router = useRouter();
  const [code, setCode] = useState(clean(useSearchParams().get('code') ?? ''));
  const [go, setGo] = useState(code.length === 6);
  const [scan, setScan] = useState(false);
  const [bad, setBad] = useState(false);
  const enter = (c: string) => {
    setBad(false);
    setCode(c);
    setGo(true);
    // So a reload in the location step comes back to the same game.
    history.replaceState(null, '', `/join?code=${c}`);
  };
  const input = useRef<HTMLInputElement>(null);
  if (go) {
    return (
      <Gate
        back={() => setGo(false)}
        onReady={async () => {
          try {
            const v = await api<PlayerView>('POST', '/api/lobbies/join', { safetyAck: true, code });
            useSession.getState().set({ lastLobby: v.id });
            router.replace(`/play/${v.id}`);
          } catch (e) {
            if ((e as ApiFailure).code === 'bad_code') {
              setBad(true);
              setGo(false);
            }
            throw e;
          }
        }}
      />
    );
  }
  return (
    <Screen title={t('joinTitle')}>
      <form className="flex flex-1 flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) enter(code); else { setBad(true); input.current?.focus(); } }}>
        <label htmlFor="code" className="px-1 font-medium">{t('codeLabel')}</label>
        <input
          id="code" ref={input} dir="ltr" aria-invalid={bad} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="code-help"
          value={code} onChange={(e) => { setBad(false); setCode(codeFrom(e.target.value) ?? clean(e.target.value)); }}
          className="num min-h-20 w-full rounded-[1.375rem] border border-hairline bg-control text-center text-[2.25rem] font-bold tracking-[0.22em] text-primary uppercase"
        />
        <p id="code-help" role={bad ? 'alert' : undefined} className={`px-1 text-[0.9375rem] ${bad ? 'font-medium text-[#ff8076]' : 'text-secondary'}`}>{t(!bad ? 'codeHelp' : code.length === 6 ? 'err_bad_code' : 'codeShort')}</p>
        <Button look="glass" onClick={() => setScan(true)} className="mt-2"><ScanLine size={20} aria-hidden />{t('scanQr')}</Button>
        <Button type="submit" look="primary" size="lg" className="mt-auto">{t('join')}</Button>
      </form>
      <Sheet open={scan} onClose={() => setScan(false)} title={t('scanQr')} note={t('scanHint')}>
        <Scanner onCode={(c) => { buzz(60); setScan(false); enter(c); }} />
        <Button className="mb-3 w-full" onClick={() => { setScan(false); setTimeout(() => input.current?.focus(), 350); }}><Keyboard size={19} aria-hidden />{t('typeCode')}</Button>
      </Sheet>
    </Screen>
  );
}

/** Reads the camera stream inside the page. No frame is stored or sent. */
function Scanner({ onCode }: { onCode: (c: string) => void }) {
  const { t } = useT();
  const [state, setState] = useState<'scan' | 'denied' | 'foreign'>('scan');
  const cb = useRef(onCode);
  cb.current = onCode;
  useEffect(() => {
    let stop: Promise<unknown> = Promise.resolve();
    let gone = false;
    const run = import('html5-qrcode').then(async ({ Html5Qrcode, Html5QrcodeSupportedFormats }) => {
      if (gone) return;
      const q = new Html5Qrcode('qr-view', { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      let done = false;
      await q.start({ facingMode: 'environment' }, { fps: 10, aspectRatio: 1, disableFlip: true }, (text) => {
        const code = codeFrom(text);
        if (!code) return setState('foreign');
        if (done) return;
        done = true;
        cb.current(code);
      }, () => {});
      return q;
    });
    run.catch(() => !gone && setState('denied'));
    return () => {
      gone = true;
      stop = run.then((q) => q?.stop()).catch(() => {});
      void stop;
    };
  }, []);
  return (
    <div className="py-3">
      {state === 'denied'
        ? <p role="alert" className="rounded-2xl bg-control p-5">{t('scanDenied')}</p>
        : <div id="qr-view" className="mx-auto aspect-square w-full max-w-80 overflow-hidden rounded-[1.375rem] bg-black [&_video]:size-full [&_video]:object-cover" />}
      {state === 'foreign' && <p role="status" className="mt-3 text-center font-medium text-warning">{t('scanNotOurs')}</p>}
    </div>
  );
}
