'use client';

import { motion } from 'framer-motion';
import { Check, Footprints } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDistance, useT, type Key } from '@/i18n';
import { useProfile } from '@/lib/useProfile';
import { Button, ButtonLink } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/controls';
import { spring } from '../ui/motion';
import { Screen } from '../ui/Screen';

/** Rounded real-world distances, metres. */
const MILESTONES: [Key, number][] = [
  ['ms1', 14_000], ['ms2', 60_000], ['ms3', 420_000], ['ms4', 1_100_000], ['ms5', 46_000_000], ['ms6', 40_075_000], ['ms7', 384_400_000],
];
MILESTONES.sort((a, b) => a[1] - b[1]);

export function JourneyScreen() {
  const { t } = useT();
  const { profile } = useProfile();
  const [total, setTotal] = useState<number | 'error' | null>(null);
  const load = () => {
    setTotal(null);
    fetch('/api/community').then((r) => (r.ok ? r.json() : Promise.reject())).then((x) => setTotal(x.totalDistanceM)).catch(() => setTotal('error'));
  };
  useEffect(load, []);
  const m = typeof total === 'number' ? total : 0;
  const i = MILESTONES.findIndex(([, d]) => d > m);
  const next = i < 0 ? null : MILESTONES[i];
  const from = i > 0 ? MILESTONES[i - 1][1] : 0;
  const part = next ? (m - from) / (next[1] - from) : 1;
  return (
    <Screen title={t('journey')} back="/steps">
      <p className="-mt-3 px-1 text-secondary">{t('journeyBody')}</p>
      {total === null ? <Skeleton className="h-44" /> : total === 'error' ? <div role="alert" className="card grid gap-3 p-5"><p>{t('journeyOffline')}</p><Button size="sm" className="justify-self-start" onClick={load}>{t('retry')}</Button></div> : m < 1 ? (
        <EmptyState icon={Footprints} title={t('journeyEmptyTitle')} body={t('journeyEmptyBody', { n: formatDistance(t, MILESTONES[0][1]), name: t(MILESTONES[0][0]) })} />
      ) : (
        <section className="card p-5" style={{ backgroundImage: 'radial-gradient(20rem 10rem at 100% 0, var(--hider-glow), transparent)' }}>
          <p className="text-[0.9375rem] text-secondary">{t('journeyTotal')}</p>
          <p className="num mt-1 text-[2.75rem] leading-tight font-bold">{formatDistance(t, m)}</p>
          {next && (
            <>
              <div role="progressbar" aria-label={t(next[0])} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} className="mt-4 h-3.5 overflow-hidden rounded-full bg-white/20">
                <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: Math.max(0.03, part) }} transition={spring} className="h-full origin-right rounded-full bg-hider ltr:origin-left" />
              </div>
              <p aria-hidden className="num mt-1.5 flex justify-between text-[0.875rem] text-secondary"><span>{formatDistance(t, from)}</span><span>{formatDistance(t, next[1])}</span></p>
              <p className="mt-2.5 font-medium">{t('journeyNext', { n: formatDistance(t, next[1] - m), name: t(next[0]) })}</p>
            </>
          )}
        </section>
      )}
      <h2 className="-mb-3 px-4 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('goals')}</h2>
      <ol className="card divide-y divide-divider">
        {MILESTONES.map(([k, d]) => {
          const done = m >= d;
          return (
            <li key={k} className="flex min-h-14 items-center gap-3.5 px-4 py-2">
              <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full ${done ? 'bg-success text-ink' : k === next?.[0] ? 'border-2 border-hider' : 'border-2 border-white/25'}`}>{done && <Check size={17} strokeWidth={3} />}</span>
              <span className="flex-1 font-medium">{t(k)}</span>
              <span className="num text-[0.9375rem] text-secondary">{formatDistance(t, d)}</span>
            </li>
          );
        })}
      </ol>
      {profile?.optInCommunity ? <p className="text-center font-medium text-success">{t('journeyJoined')}</p> : <ButtonLink href="/settings/privacy" look="hider" size="lg">{t('journeyJoin')}</ButtonLink>}
    </Screen>
  );
}
