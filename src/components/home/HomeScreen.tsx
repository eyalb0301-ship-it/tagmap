'use client';

import { motion } from 'framer-motion';
import { Footprints, Mail, MapPin, Play, Plus, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatDistance, useT } from '@/i18n';
import { EARTH_M, earthPercent, JOURNEY, km2, lapsOf, nextGoal, stepsOf, stepsText, WALKS } from '@/lib/steps';
import { useCommunity } from '@/lib/useCommunity';
import { useUnread } from '@/lib/useNews';
import { useSession } from '@/store/session';
import { onWalkReady, useWalk } from '@/store/walk';
import { Globe } from '../globe/Globe';
import { Button, ButtonLink } from '../ui/Button';
import { press } from '../ui/motion';
import { HowItWorks } from './HowItWorks';

/** Set by scripts/vercel-build.mjs to a short reason when there is no working database, so no games. */
const NO_DATABASE = process.env.NEXT_PUBLIC_NO_DATABASE;
/** Coming back to this screen within this time costs no request. */
const FRESH_MS = 10 * 60_000;

const MotionLink = motion.create(Link);

/** One phone screen, top to bottom: how far we walked, the Earth, my part, and the two ways into a game. The Earth takes whatever height is left. */
export function HomeScreen() {
  const { t } = useT();
  const lastLobby = useSession((s) => s.lastLobby);
  const unread = useUnread();
  const { totalM: mine, joined } = useWalk();
  const { m: all, failed } = useCommunity(FRESH_MS);
  const [read, setRead] = useState(false);
  const [how, setHow] = useState(false);
  useEffect(() => onWalkReady(() => setRead(true)), []);

  // Until somebody joins the shared journey, or without internet, the player's own way is the one to show.
  const own = !(all && all >= 1) && stepsOf(mine) > 0;
  const m = own ? mine : (all ?? 0);
  const ready = read && (all !== null || failed);
  const title = t(own ? 'journeyMine' : 'journey');
  const laps = lapsOf(m);
  const percent = earthPercent(m % EARTH_M);
  const goal = nextGoal(own ? WALKS : JOURNEY, m);
  const steps = stepsOf(mine);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-3 px-safe pt-safe pb-safe mid:gap-2 md:max-w-lg split:grid split:max-w-4xl split:grid-cols-2 split:content-center split:gap-x-12 split:gap-y-6">
      <header className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center split:col-span-2">
        <img src="/icons/logo.webp" alt="TagMap" width={36} height={36} className="size-9 rounded-[0.625rem] shadow-[0_0_0_1px_rgba(255,255,255,.1)]" />
        <h1 className="text-center text-base font-medium tracking-normal text-secondary">{title}</h1>
        <Link href="/news" aria-label={unread ? `${t('news')}, ${t('newsUnread', { n: unread })}` : t('news')} className="relative grid size-11 place-items-center rounded-full text-secondary">
          <Mail size={23} aria-hidden />
          {unread > 0 && <span aria-hidden className="absolute end-1.5 top-1.5 size-3 rounded-full border-2 border-canvas bg-seeker" />}
        </Link>
      </header>

      <section aria-label={title} aria-busy={!ready} className={`text-center transition-opacity duration-300 split:self-end ${ready ? '' : 'opacity-0'}`}>
        <p className="flex items-baseline justify-center gap-2">
          <span className="num text-[clamp(2.5rem,9dvh,4.75rem)] leading-none font-bold tracking-tight">{m ? km2(m) : 0}</span>
          <span className="text-[1.5rem] font-semibold text-secondary">{t('kmUnit')}</span>
        </p>
        <p className="mt-1.5 text-[0.9375rem] text-balance mid:mt-1 text-secondary">
          {laps || !goal ? t('homeLaps', { n: laps }) : <>{t(m ? 'walkNext' : 'homeFirstGoal', { name: t(goal.key) })}{m > 0 && <> · <span className="whitespace-nowrap">{t('walkLeft', { n: formatDistance(t, Math.ceil(goal.at - m)) })}</span></>}</>}
        </p>
        <p className="num mt-0.5 text-[1.5rem] leading-tight font-bold text-hider mid:text-[1.375rem]">{percent}</p>
      </section>

      {/* A still picture in a box that knows its own size, so the Earth fits any phone without a script. */}
      <div className="@container-size min-h-20 flex-1 basis-0 split:col-start-2 split:row-span-3 split:row-start-2 split:h-[min(27rem,64dvh)]">
        <Link href={own ? '/steps' : '/journey'} aria-label={`${title}, ${t('earthOf', { p: percent })}`} className="mx-auto grid h-full w-fit place-items-center rounded-full">
          <span aria-hidden className="contents">
            <Globe part={(m % EARTH_M) / EARTH_M} thick className="w-[min(100cqw,100cqh,26rem)]">
              <span dir="ltr" className="num grid h-[max(1.75rem,16cqh)] max-h-11 min-w-[max(1.75rem,16cqh)] place-items-center rounded-full border border-white/35 bg-canvas/85 px-[0.5em] text-[clamp(1rem,8cqh,1.375rem)] font-bold">
                {laps ? `${laps}×` : <MapPin size={21} strokeWidth={2.4} className="text-seeker" />}
              </span>
            </Globe>
          </span>
        </Link>
      </div>

      <div className="grid justify-items-center gap-0.5 mid:gap-0 split:gap-2">
        <Link href="/steps" className={`flex min-h-12 max-w-full items-center gap-3 rounded-2xl px-3 transition-opacity duration-300 ${ready ? '' : 'opacity-0'}`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hider-glow text-hider"><Footprints size={20} aria-hidden /></span>
          <span className="min-w-0">
            <span className="block text-[1.0625rem] leading-snug font-semibold">{t('homeMine', { d: t('km', { n: km2(mine) }) })}</span>
            <span className="block text-[0.875rem] leading-snug text-secondary">{steps ? stepsText(t, steps) : t('homeFirst')}{steps > 0 && !own && joined === false && ` · ${t('homeNotCounted')}`}</span>
          </span>
        </Link>
        <button type="button" onClick={() => setHow(true)} className={`min-h-11 rounded-full px-4 text-[0.9375rem] font-medium text-secondary underline decoration-white/30 underline-offset-4 mid:-my-1.5 mid:min-h-10 ${lastLobby ? 'short:hidden' : ''}`}>{t('howCta')}</button>
      </div>

      <section aria-labelledby="start" className="grid gap-3 mid:gap-2 split:self-start">
        <h2 id="start" className="sr-only">{t(NO_DATABASE ? 'tutorial' : 'startHow')}</h2>
        {NO_DATABASE ? (
          <>
            <ButtonLink href="/tutorial" look="primary" size="lg">{t('tutorial')}</ButtonLink>
            <p className="text-center text-[0.9375rem] text-secondary">{t('noDatabase')}{NO_DATABASE !== 'missing-settings' && <span dir="ltr" className="block">{NO_DATABASE}</span>}</p>
          </>
        ) : (
          <>
            {lastLobby && <ButtonLink href={`/play/${lastLobby}`} look="hider" className="mid:min-h-11"><Play size={19} fill="currentColor" aria-hidden />{t('resumeGame')}</ButtonLink>}
            <div className="grid grid-cols-2 gap-3">
              <Tile href="/create" icon={Plus} main>{t('createGame')}</Tile>
              <Tile href="/join" icon={Users}>{t('joinGame')}</Tile>
            </div>
          </>
        )}
      </section>
      <HowItWorks open={how} onClose={() => setHow(false)} />
    </main>
  );
}

function Tile({ href, icon: Icon, children, main = false }: { href: string; icon: LucideIcon; children: string; main?: boolean }) {
  return (
    <MotionLink href={href} {...press} className={`grid min-h-30 content-center justify-items-center gap-2.5 rounded-[1.75rem] px-1.5 py-3 text-center mid:min-h-24 mid:gap-1.5 mid:py-2 short:min-h-21 ${main ? 'bg-primary text-ink' : 'border-[1.5px] border-white/35 bg-elevated'}`}>
      <span className={`grid size-12 place-items-center rounded-2xl mid:size-10 ${main ? 'bg-ink text-primary' : 'bg-hider-glow text-hider'}`}><Icon size={25} strokeWidth={2.4} aria-hidden /></span>
      <span className="text-[1.0625rem] leading-tight font-bold max-[350px]:text-base">{children}</span>
    </MotionLink>
  );
}
