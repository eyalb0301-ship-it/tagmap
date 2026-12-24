'use client';

import { motion } from 'framer-motion';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDistance, useT } from '@/i18n';
import { count, EARTH_M, earthPercent, nextWalk, stepsOf } from '@/lib/steps';
import { useProfile } from '@/lib/useProfile';
import { useWalk, walkedToday } from '@/store/walk';
import { Globe } from '../globe/Globe';
import { ButtonLink } from '../ui/Button';
import { Group, Row } from '../ui/controls';
import { press } from '../ui/motion';
import { Sheet } from '../ui/Sheet';

/** Share of the current lap. */
const lap = (m: number) => (m % EARTH_M) / EARTH_M;

function NextWalk({ m }: { m: number }) {
  const { t } = useT();
  const next = nextWalk(m);
  if (!next) return <p className="text-[0.875rem] font-medium text-hider">{t('earthLaps', { n: Math.floor(m / EARTH_M) })}</p>;
  return (
    <div>
      <div role="progressbar" aria-label={t('walkNext', { name: t(next.key) })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(next.part * 100)} className="h-2 overflow-hidden rounded-full bg-white/12">
        <div className="h-full rounded-full bg-hider" style={{ width: `${Math.max(2, next.part * 100)}%` }} />
      </div>
      <p className="mt-1.5 text-[0.8125rem] leading-snug text-secondary">{t('journeyNext', { n: formatDistance(t, Math.ceil(next.at - m)), name: t(next.key) })}</p>
    </div>
  );
}

/** Steps so far, on the way round the Earth. Reads only what this phone has stored: no location, no request. */
export function EarthCard() {
  const { t } = useT();
  const m = useWalk((s) => s.totalM);
  const [open, setOpen] = useState(false);
  const percent = earthPercent(m);
  return (
    <section aria-label={t('earthTitle')}>
      <motion.button type="button" {...press} onClick={() => setOpen(true)} aria-haspopup="dialog" className="card flex w-full items-center gap-4 p-3.5 text-start">
        <Globe part={lap(m)} label={t('earthRing')} valueText={percent} className="w-24" />
        <span className="min-w-0 flex-1">
          <span className="block text-[0.8125rem] font-medium text-secondary">{t('earthTitle')}</span>
          <span className="num block text-[1.375rem] leading-tight font-bold">{t('stepsN', { n: count(stepsOf(m)) })}</span>
          <span className="num mt-0.5 mb-2 block text-[0.8125rem] text-secondary">{formatDistance(t, m)} · {t('earthOf', { p: percent })}</span>
          <NextWalk m={m} />
        </span>
        <ChevronLeft size={18} aria-hidden className="shrink-0 text-tertiary ltr:rotate-180" />
      </motion.button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('earthTitle')}><Detail /></Sheet>
    </section>
  );
}

/** Mounted only while open, so the profile and the community total load only for someone who asks. */
function Detail() {
  const { t } = useT();
  const { totalM: m, games, day } = useWalk();
  useProfile();
  const [together, setTogether] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    fetch('/api/community').then((r) => (r.ok ? r.json() : null)).then((x) => on && x && setTogether(x.totalDistanceM), () => {});
    return () => {
      on = false;
    };
  }, []);
  const percent = earthPercent(m);
  const end = (n: number) => <span className="num text-end font-semibold">{t('stepsN', { n: count(stepsOf(n)) })}<span className="block text-[0.8125rem] font-normal text-secondary">{formatDistance(t, n)}</span></span>;
  return (
    <div className="grid gap-5 pt-2">
      <Globe part={lap(m)} label={t('earthRing')} valueText={percent} className="w-60 justify-self-center" />
      <div className="text-center">
        <p className="num text-[2.25rem] leading-none font-bold">{percent}</p>
        <p className="mt-2 text-secondary">{t('earthFull', { km: count(EARTH_M / 1000), n: count(stepsOf(EARTH_M)) })}</p>
      </div>
      <NextWalk m={m} />
      <Group note={t('stepsNote')}>
        <Row title={t('stepsToday')} end={end(walkedToday(day))} />
        <Row title={t('stepsTotal')} hint={t('stepsGames', { n: games })} end={end(m)} />
        {together !== null && <Row title={t('stepsTogether')} hint={t('earthOf', { p: earthPercent(together) })} end={end(together)} />}
      </Group>
      <ButtonLink href="/journey">{t('journey')}</ButtonLink>
    </div>
  );
}
