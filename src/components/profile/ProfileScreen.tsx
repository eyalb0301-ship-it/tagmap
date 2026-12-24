'use client';

import { Footprints, LogOut, Pencil, ShieldCheck, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { nicknameSchema } from '@/engine';
import { errorKey, formatDistance, useT } from '@/i18n';
import { forgetSession, getSupabase, serverInfo } from '@/lib/api';
import { useProfile } from '@/lib/useProfile';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import { Button, ButtonLink } from '../ui/Button';
import { Group, RowButton, RowLink, Skeleton } from '../ui/controls';
import { Screen } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';

const hm = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;

export function ProfileScreen() {
  const { t } = useT();
  const { s, profile: p, update } = useProfile();
  const session = useSession();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState('');
  const [bad, setBad] = useState(false);
  const nick = p?.nickname || session.nickname || t('guest');

  return (
    <Screen title={t('profile')}>
      <section className="card flex items-center gap-4 p-4">
        <span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-hider-glow text-[1.75rem] font-bold text-hider">{[...nick][0]}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[1.375rem] font-bold">{nick}</p>
          <p className="text-[0.875rem] text-secondary">{t(p && !p.isGuest ? 'linked' : 'guest')}</p>
        </div>
        <button type="button" aria-label={t('nickLabel')} onClick={() => { setName(session.nickname); setBad(false); setEdit(true); }} className="grid size-11 place-items-center rounded-full bg-control"><Pencil size={18} /></button>
      </section>

      {s.state === 'loading' && <Skeleton className="h-60" />}
      {s.state === 'error' && <p role="alert" className="card p-4 text-secondary">{t(errorKey(s.code))}</p>}
      {(s.state === 'none' || (p && !p.optInStats && p.totalGames === 0)) && (
        <section className="card grid gap-3 p-5">
          <h2 className="text-[1.125rem] font-semibold">{t('statsOff')}</h2>
          <p className="text-secondary">{t(p ? 'statsOffBody' : 'noAccount')}</p>
          {p && <ButtonLink href="/settings/privacy" size="sm" className="justify-self-start">{t('privacy')}</ButtonLink>}
        </section>
      )}
      {p && (p.optInStats || p.totalGames > 0) && (
        <dl className="grid grid-cols-2 gap-2.5">
          {([
            ['statsGames', p.totalGames], ['distance', formatDistance(t, p.totalDistanceM)], ['statsSteps', p.estimatedSteps.toLocaleString('en-US')],
            ['catches', p.catches], ['statsHider', hm(p.timeHiderS)], ['statsSeeker', hm(p.timeSeekerS)], ['missionsDone', p.missions], ['powerupsUsed', p.powerupsUsed],
          ] as const).map(([k, v]) => (
            <div key={k} className="card flex flex-col-reverse justify-end p-4">
              <dt className="text-[0.875rem] text-secondary">{t(k)}</dt>
              <dd className="num text-[1.625rem] font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <Group>
        <RowLink href="/replays" icon={<Video size={18} aria-hidden />} title={t('replays')} />
        <RowLink href="/journey" icon={<Footprints size={18} aria-hidden />} title={t('journey')} />
        <RowLink href="/settings/privacy" icon={<ShieldCheck size={18} aria-hidden />} title={t('privacy')} />
      </Group>

      <Account linked={!!p && !p.isGuest} />

      <Sheet open={edit} onClose={() => setEdit(false)} title={t('nickLabel')}>
        <form
          noValidate className="grid gap-3 py-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = nicknameSchema.safeParse(name);
            if (!r.success) return setBad(true);
            if (p && !(await update({ nickname: r.data }))) return;
            session.set({ nickname: r.data });
            setEdit(false);
          }}
        >
          <input aria-label={t('nickLabel')} aria-invalid={bad} aria-describedby="nh" maxLength={20} value={name} onChange={(e) => { setName(e.target.value); setBad(false); }} className="min-h-13 rounded-2xl border border-hairline bg-control px-4 text-[1.0625rem]" />
          <p id="nh" className={`text-[0.875rem] ${bad ? 'text-[#ff8076]' : 'text-secondary'}`}>{t(bad ? 'nickError' : 'nickHelp')}</p>
          <Button type="submit" look="primary" size="lg">{t('save')}</Button>
        </form>
      </Sheet>
    </Screen>
  );
}

function Account({ linked }: { linked: boolean }) {
  const { t } = useT();
  const [mode, setMode] = useState<'supabase' | 'local' | null>(null);
  useEffect(() => void serverInfo().then((i) => setMode(i.mode), () => {}), []);
  if (!mode) return null;
  if (mode === 'local') return <p className="px-4 text-[0.875rem] text-secondary">{t('linkLocal')}</p>;
  if (linked) {
    return <Group><RowButton icon={<LogOut size={18} />} title={t('signOut')} onClick={() => void forgetSession().then(() => { useSession.getState().wipe(); location.assign('/'); })} /></Group>;
  }
  const link = async (provider: 'google' | 'apple') => {
    const db = (await getSupabase())!;
    const { data } = await db.auth.getSession();
    const options = { redirectTo: `${location.origin}/profile` };
    // Linking keeps the guest's history. Without a guest account it is an ordinary sign-in.
    const { error } = data.session ? await db.auth.linkIdentity({ provider, options }) : await db.auth.signInWithOAuth({ provider, options });
    if (error) toast(t('err_server'), 'bad');
  };
  return (
    <section className="card grid gap-3 p-5">
      <h2 className="text-[1.125rem] font-semibold">{t('linkTitle')}</h2>
      <p className="text-[0.9375rem] text-secondary">{t('linkBody')}</p>
      <Button look="primary" onClick={() => void link('google')}>{t('linkGoogle')}</Button>
      <Button onClick={() => void link('apple')}>{t('linkApple')}</Button>
    </section>
  );
}
