'use client';

import { Check } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { nicknameSchema } from '@/engine';
import { errorKey, useT, type Key } from '@/i18n';
import { ageOn, COUNTRIES, minAgeFor } from '@/lib/age';
import { api, ApiFailure } from '@/lib/api';
import { ensureLocation } from '@/store/location';
import { isAgeBlocked, onSessionReady, useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { toast } from '@/store/toasts';
import { Button, ButtonLink } from '../ui/Button';
import { LocationPrompt } from '../ui/LocationPrompt';
import { Screen } from '../ui/Screen';
import { Skeleton } from '../ui/controls';

type Step = 'nick' | 'age' | 'safety';

/** Nickname → age → safety, skipping what is already settled. Safety is asked before every match, on purpose. */
export function Gate(p: { back: string | (() => void); onReady: () => Promise<void> }) {
  return <><Steps {...p} /><LocationPrompt /></>;
}

function Steps({ back, onReady }: { back: string | (() => void); onReady: () => Promise<void> }) {
  const { t } = useT();
  const session = useSession();
  const [step, setStep] = useState<Step | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => onSessionReady(() => {
    const s = useSession.getState();
    setStep(!s.nickname ? 'nick' : !s.age?.ok ? 'age' : 'safety');
  }), []);

  if (step === null) return <Screen title="TagMap" back={back}><Skeleton className="h-40" /></Screen>;
  if (step !== 'nick' && isAgeBlocked(session.age)) return <TooYoung minAge={session.age!.minAge} />;

  if (step === 'nick') return <Nick back={back} onDone={(nickname) => { session.set({ nickname }); setStep(session.age?.ok ? 'safety' : 'age'); }} />;

  if (step === 'age') {
    return (
      <Age
        back={back} busy={busy}
        onDone={async (country, dob) => {
          const minAge = minAgeFor(country);
          // Checked on the device first, so an under-age visitor never gets a server account.
          if (ageOn(dob)! < minAge) return session.set({ age: { ok: false, minAge, at: Date.now() } });
          setBusy(true);
          try {
            await api('PATCH', '/api/profile', { nickname: session.nickname, age: { country, dob } });
            session.set({ age: { ok: true, minAge, at: Date.now() } });
            setStep('safety');
          } catch (e) {
            toast(t(errorKey((e as ApiFailure).code)), 'bad');
          }
          setBusy(false);
        }}
      />
    );
  }

  return (
    <Safety
      back={back} busy={busy}
      onDone={async () => {
        setBusy(true);
        try {
          await ensureLocation();
          await api('PATCH', '/api/profile', { nickname: session.nickname });
          await onReady();
          useSettings.getState().set({ played: true });
        } catch (e) {
          const code = (e as ApiFailure).code;
          if (code === 'age_required') {
            // The server does not know this device yet (new account, or a restarted local server).
            session.set({ age: null });
            setStep('age');
          } else toast(t(errorKey(code)), 'bad');
        }
        setBusy(false);
      }}
    />
  );
}

const FIELD = 'min-h-13 w-full rounded-2xl border border-hairline bg-control px-4 text-[1.0625rem] text-primary';

function Nick({ back, onDone }: { back: string | (() => void); onDone: (n: string) => void }) {
  const { t } = useT();
  const [value, setValue] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <Screen title={t('nickTitle')} back={back}>
      <form
        noValidate className="flex flex-1 flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const r = nicknameSchema.safeParse(value);
          if (r.success) onDone(r.data);
          else setBad(true);
        }}
      >
        <label htmlFor="nick" className="px-1 font-medium">{t('nickLabel')}</label>
        <input id="nick" autoFocus autoComplete="nickname" maxLength={20} value={value} onChange={(e) => { setValue(e.target.value); setBad(false); }} aria-invalid={bad} aria-describedby="nick-help" className={FIELD} />
        <p id="nick-help" role={bad ? 'alert' : undefined} className={`px-1 text-[0.9375rem] ${bad ? 'text-[#ff8076]' : 'text-secondary'}`}>{t(bad ? 'nickError' : 'nickHelp')}</p>
        <Button type="submit" look="primary" size="lg" className="mt-auto">{t('continue')}</Button>
      </form>
    </Screen>
  );
}

function Age({ back, busy, onDone }: { back: string | (() => void); busy: boolean; onDone: (country: string, dob: string) => void }) {
  const { t, lang } = useT();
  const [country, setCountry] = useState('IL');
  const [d, setD] = useState({ day: '', month: '', year: '' });
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const region = new Intl.Locale(navigator.language).region;
    if (region && COUNTRIES.includes(region) && !navigator.language.startsWith('en')) setCountry(region);
  }, []);
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: 'region' });
    return COUNTRIES.map((c) => [c, names.of(c) ?? c] as const).sort((a, b) => a[1].localeCompare(b[1], lang));
  }, [lang]);
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString(lang, { month: 'long' })), [lang]);
  const year = new Date().getFullYear();
  const select = (k: 'day' | 'month' | 'year', label: Key, opts: [string, string][]) => (
    <label className="grid gap-1.5 text-[0.875rem] text-secondary">
      {t(label)}
      <select value={d[k]} onChange={(e) => { setD({ ...d, [k]: e.target.value }); setBad(false); }} aria-invalid={bad} className={`${FIELD} appearance-none px-3 text-center`}>
        <option value="" disabled>—</option>
        {opts.map(([v, l]) => <option key={v} value={v} className="bg-elevated">{l}</option>)}
      </select>
    </label>
  );
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <Screen title={t('ageTitle')} back={back}>
      <form
        className="flex flex-1 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          const dob = `${d.year}-${d.month}-${d.day}`;
          if (ageOn(dob) === null) setBad(true);
          else onDone(country, dob);
        }}
      >
        <p className="-mt-3 px-1 text-secondary">{t('ageBody')}</p>
        <label className="grid gap-1.5 font-medium">
          <span className="px-1">{t('country')}</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)} autoComplete="country" className={FIELD}>
            {countries.map(([c, n]) => <option key={c} value={c} className="bg-elevated">{n}</option>)}
          </select>
        </label>
        <fieldset aria-describedby={bad ? 'dob-bad' : undefined}>
          <legend className="mb-2 px-1 font-medium">{t('dob')}</legend>
          <div className="grid grid-cols-[1fr_1.5fr_1.2fr] gap-2">
            {select('day', 'dobDay', Array.from({ length: 31 }, (_, i) => [pad(i + 1), String(i + 1)]))}
            {select('month', 'dobMonth', months.map((m, i) => [pad(i + 1), m]))}
            {select('year', 'dobYear', Array.from({ length: 100 }, (_, i) => [String(year - i), String(year - i)]))}
          </div>
          {bad && <p id="dob-bad" role="alert" className="mt-2 px-1 text-[0.9375rem] text-[#ff8076]">{t('dobError')}</p>}
        </fieldset>
        <Button type="submit" look="primary" size="lg" disabled={busy} className="mt-auto">{t('continue')}</Button>
      </form>
    </Screen>
  );
}

function TooYoung({ minAge }: { minAge: number }) {
  const { t } = useT();
  return (
    <Screen title={t('tooYoungTitle')}>
      <p className="-mt-2 px-1 text-[1.0625rem] text-secondary">{t('tooYoungBody', { n: minAge })}</p>
      <div className="mt-auto grid gap-3">
        <ButtonLink href="/tutorial" look="primary" size="lg">{t('tutorial')}</ButtonLink>
      </div>
    </Screen>
  );
}

const RULES: Key[] = ['safety1', 'safety2', 'safety3', 'safety4', 'safety5'];

function Safety({ back, busy, onDone }: { back: string | (() => void); busy: boolean; onDone: () => void }) {
  const { t } = useT();
  const [ok, setOk] = useState<Key[]>([]);
  const all = ok.length === RULES.length;
  return (
    <Screen title={t('safetyTitle')} back={back}>
      <p className="-mt-3 px-1 text-secondary">{t('safetyBody')}</p>
      <div className="card divide-y divide-divider overflow-hidden">
        {RULES.map((r) => {
          const on = ok.includes(r);
          return (
            <label key={r} className="flex min-h-16 cursor-pointer items-center gap-3.5 px-4 py-3 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-primary">
              <input type="checkbox" checked={on} onChange={() => setOk(on ? ok.filter((x) => x !== r) : [...ok, r])} className="sr-only" />
              <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full transition-colors ${on ? 'bg-success text-ink' : 'border-2 border-white/35'}`}>{on && <Check size={18} strokeWidth={3} />}</span>
              <span className="font-medium">{t(r)}</span>
            </label>
          );
        })}
      </div>
      <div className="mt-auto grid gap-2.5">
        {!all && <p className="text-center text-[0.9375rem] text-secondary">{t('selectAll')}</p>}
        <Button look="primary" size="lg" disabled={!all || busy} onClick={onDone}>{busy ? t('loading') : t('safetyCta')}</Button>
      </div>
    </Screen>
  );
}
