'use client';

import { motion } from 'framer-motion';
import { CircleUserRound, GraduationCap, Inbox, Play, Plus, Settings, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useT, type Lang } from '@/i18n';
import { useUnread } from '@/lib/useNews';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { Button, ButtonLink } from '../ui/Button';
import { Segmented } from '../ui/controls';
import { press, spring } from '../ui/motion';
import { EarthCard } from './EarthCard';
import { HowItWorks } from './HowItWorks';
import { InstallCard } from './InstallCard';

/** Set by scripts/vercel-build.mjs to a short reason when there is no working database, so no games. */
const NO_DATABASE = process.env.NEXT_PUBLIC_NO_DATABASE;

const MotionLink = motion.create(Link);

export function HomeScreen() {
  const { t, lang } = useT();
  const set = useSettings((s) => s.set);
  const lastLobby = useSession((s) => s.lastLobby);
  const unread = useUnread();
  const [how, setHow] = useState(false);
  const tiles: [string, string, LucideIcon, string][] = [
    ['/tutorial', t('tutorialShort'), GraduationCap, 'text-mission'],
    ['/profile', t('profile'), CircleUserRound, 'text-primary'],
    ['/settings', t('settings'), Settings, 'text-primary'],
  ];
  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip px-safe pt-safe pb-safe">
      <div className="flex items-center justify-between">
        <Segmented<Lang> label={t('language')} value={lang} onChange={(l) => set({ lang: l })} options={[{ value: 'he', label: 'עב' }, { value: 'en', label: 'EN' }]} className="w-32" />
        <Link href="/news" prefetch={false} aria-label={unread ? `${t('news')}, ${t('newsUnread', { n: unread })}` : t('news')} className="relative grid size-12 place-items-center rounded-full bg-control">
          <Inbox size={22} aria-hidden />
          {unread > 0 && <span className="num absolute -end-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-seeker px-1 text-xs font-bold text-ink">{unread}</span>}
        </Link>
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center py-8 text-center">
        <div aria-hidden className="absolute top-1/2 left-1/2 -z-10 size-[30rem] -translate-1/2">
          <div className="size-full animate-[ambient_6s_ease-in-out_4_alternate] bg-[radial-gradient(circle_at_58%_38%,var(--seeker-glow),transparent_34%),radial-gradient(circle_at_36%_64%,var(--hider-glow),transparent_32%)]" />
        </div>
        <motion.img
          src="/icons/logo.webp" alt="" width={168} height={168} fetchPriority="high"
          initial={{ scale: 0.86, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}
          className="size-42 rounded-[2.375rem] shadow-[0_0_0_1px_rgba(255,255,255,.1),0_24px_60px_rgba(0,0,0,.6)]"
        />
        <h1 className="mt-7 text-[3rem] leading-none font-bold" dir="ltr">TagMap</h1>
        <p className="mt-3 max-w-72 text-[1.125rem] text-balance text-secondary">{t('pitch')}</p>
      </div>

      <div className="grid gap-3">
        {lastLobby && <ButtonLink href={`/play/${lastLobby}`} look="hider" size="lg"><Play size={20} fill="currentColor" aria-hidden />{t('resumeGame')}</ButtonLink>}
        {NO_DATABASE ? (
          <>
            <ButtonLink href="/tutorial" look="primary" size="lg">{t('tutorial')}</ButtonLink>
            <p className="text-center text-[0.875rem] text-secondary">{t('noDatabase')}{NO_DATABASE !== 'missing-settings' && <span dir="ltr" className="block">{NO_DATABASE}</span>}</p>
          </>
        ) : (
          <>
            <ButtonLink href="/create" look="primary" size="lg" className="min-h-16 text-[1.1875rem] font-bold shadow-[0_8px_32px_rgba(245,247,250,.16)]"><Plus size={22} strokeWidth={2.6} aria-hidden />{t('createGame')}</ButtonLink>
            <ButtonLink href="/join" look="outline" size="lg"><Users size={20} aria-hidden />{t('joinGame')}</ButtonLink>
            <Button look="plain" onClick={() => setHow(true)}>{t('howCta')}</Button>
          </>
        )}
        <EarthCard />
        <nav aria-label={t('menu')} className="grid grid-cols-3 gap-2">
          {tiles.map(([href, label, Icon, color]) => (
            <MotionLink key={href} href={href} prefetch={false} aria-label={label} {...press} className="flex flex-col items-center gap-1.5 rounded-2xl py-1 text-[0.8125rem] font-medium">
              <span className="grid size-14 place-items-center rounded-[1.125rem] border border-divider bg-elevated shadow-[inset_0_1px_0_rgba(255,255,255,.08)]"><Icon size={24} strokeWidth={1.9} className={color} aria-hidden /></span>
              {label}
            </MotionLink>
          ))}
        </nav>
        <InstallCard />
      </div>
      <HowItWorks open={how} onClose={() => setHow(false)} />
    </main>
  );
}
