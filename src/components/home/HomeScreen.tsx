'use client';

import { motion } from 'framer-motion';
import { ChevronLeft, Play, Plus, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useT } from '@/i18n';
import { useSession } from '@/store/session';
import { Button, ButtonLink } from '../ui/Button';
import { press, spring } from '../ui/motion';
import { HowItWorks } from './HowItWorks';

/** Set by scripts/vercel-build.mjs to a short reason when there is no working database, so no games. */
const NO_DATABASE = process.env.NEXT_PUBLIC_NO_DATABASE;

const MotionLink = motion.create(Link);

/** The first screen has one job: start a game or join one. Everything else is a tab away. */
export function HomeScreen() {
  const { t } = useT();
  const lastLobby = useSession((s) => s.lastLobby);
  const [how, setHow] = useState(false);
  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip px-safe pt-safe pb-safe md:max-w-3xl md:justify-center">
      <div className="relative flex flex-1 flex-col items-center justify-center pt-6 pb-8 text-center md:flex-none md:pt-0 short:flex-none short:pt-2 short:pb-4">
        <div aria-hidden className="absolute top-1/2 left-1/2 -z-10 size-[26rem] -translate-1/2">
          <div className="size-full animate-[ambient_6s_ease-in-out_4_alternate] bg-[radial-gradient(circle_at_58%_38%,var(--seeker-glow),transparent_34%),radial-gradient(circle_at_36%_64%,var(--hider-glow),transparent_32%)]" />
        </div>
        <motion.img
          src="/icons/logo.webp" alt="" width={112} height={112} fetchPriority="high"
          initial={{ scale: 0.86, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}
          className="size-28 rounded-[1.625rem] short:size-14 short:rounded-2xl shadow-[0_0_0_1px_rgba(255,255,255,.1),0_18px_44px_rgba(0,0,0,.6)]"
        />
        <h1 className="mt-5 text-[2.5rem] leading-none font-bold short:mt-2 short:text-[1.75rem]" dir="ltr">TagMap</h1>
        <p className="mt-2.5 max-w-72 text-[1.0625rem] text-balance text-secondary short:hidden">{t('pitch')}</p>
      </div>

      <section aria-labelledby="start" className="grid gap-3">
        <h2 id="start" className="px-1 text-[1.25rem] font-bold">{t(NO_DATABASE ? 'tutorial' : 'startHow')}</h2>
        {NO_DATABASE ? (
          <>
            <ButtonLink href="/tutorial" look="primary" size="lg">{t('tutorial')}</ButtonLink>
            <p className="text-center text-[0.9375rem] text-secondary">{t('noDatabase')}{NO_DATABASE !== 'missing-settings' && <span dir="ltr" className="block">{NO_DATABASE}</span>}</p>
          </>
        ) : (
          <>
            {lastLobby && <ButtonLink href={`/play/${lastLobby}`} look="hider" size="lg"><Play size={20} fill="currentColor" aria-hidden />{t('resumeGame')}</ButtonLink>}
            <div className="grid gap-3 md:grid-cols-2">
              <Choice href="/create" icon={Plus} title={t('createNew')} body={t('createHint')} main />
              <Choice href="/join" icon={Users} title={t('joinGame')} body={t('joinHint')} />
            </div>
            <Button look="plain" className="justify-self-center" onClick={() => setHow(true)}>{t('howCta')}</Button>
          </>
        )}
      </section>
      <HowItWorks open={how} onClose={() => setHow(false)} />
    </main>
  );
}

function Choice({ href, icon: Icon, title, body, main = false }: { href: string; icon: LucideIcon; title: string; body: string; main?: boolean }) {
  return (
    <MotionLink href={href} {...press} className={`flex min-h-24 items-center gap-4 rounded-[1.375rem] p-4 text-start short:py-3 ${main ? 'bg-primary text-ink shadow-[0_8px_32px_rgba(245,247,250,.16)]' : 'border-[1.5px] border-white/35 bg-elevated'}`}>
      <span className={`grid size-13 shrink-0 place-items-center rounded-2xl ${main ? 'bg-ink text-primary' : 'bg-hider-glow text-hider'}`}><Icon size={26} strokeWidth={2.4} aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[1.1875rem] font-bold">{title}</span>
        <span className={`mt-0.5 block text-[0.9375rem] leading-snug ${main ? 'text-ink/80' : 'text-secondary'}`}>{body}</span>
      </span>
      <ChevronLeft size={20} aria-hidden className="shrink-0 ltr:rotate-180" />
    </MotionLink>
  );
}
