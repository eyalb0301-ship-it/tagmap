'use client';

import { Check, Footprints, Globe2, MapPin, Smartphone, Video, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDistance, useT, type Key } from '@/i18n';
import { count, EARTH_M, earthPercent, nextWalk, stepsOf, WALKS } from '@/lib/steps';
import { useProfile } from '@/lib/useProfile';
import { onWalkReady, useWalk, walkedToday } from '@/store/walk';
import { Globe } from '../globe/Globe';
import { ButtonLink } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Group, Row, RowLink, Skeleton } from '../ui/controls';
import { Screen } from '../ui/Screen';

/** Share of the current lap. */
const lap = (m: number) => (m % EARTH_M) / EARTH_M;

/** Steps so far, on the way round the Earth. Reads what this phone has stored, and never asks for a location. */
export function StepsScreen() {
  const { t } = useT();
  const m = useWalk((s) => s.totalM);
  const [ready, setReady] = useState(false);
  useEffect(() => onWalkReady(() => setReady(true)), []);
  // Catches up with an existing account, for someone who also played on another phone.
  useProfile();
  const walked = stepsOf(m) > 0;
  return (
    <Screen title={t('steps')} back={null} wide>
      {!ready ? <><Skeleton className="h-64" /><Skeleton className="h-40" /></> : (
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
          {walked ? <Progress m={m} /> : (
            <EmptyState icon={Footprints} title={t('stepsEmptyTitle')} body={t('stepsEmptyBody')}>
              <ButtonLink href="/" look="primary" size="lg">{t('startGame')}</ButtonLink>
            </EmptyState>
          )}
          <div className="grid grid-cols-1 gap-6">
            {!walked && <HowCounted />}
            <Goals m={m} />
            <Group title={t('stepsMore')}>
              <RowLink href="/journey" icon={<Globe2 size={18} aria-hidden />} title={t('journey')} hint={t('journeyHint')} />
              <RowLink href="/replays" icon={<Video size={18} aria-hidden />} title={t('replays')} hint={t('replaysHint')} />
            </Group>
          </div>
        </div>
      )}
    </Screen>
  );
}

function Progress({ m }: { m: number }) {
  const { t } = useT();
  const { games, day } = useWalk();
  const next = nextWalk(m);
  const today = walkedToday(day);
  const percent = earthPercent(m);
  const end = (n: number) => <span className="num shrink-0 text-end font-semibold">{t('stepsN', { n: count(stepsOf(n)) })}<span className="block text-[0.875rem] font-normal text-secondary">{formatDistance(t, n)}</span></span>;
  return (
    <div className="grid grid-cols-1 gap-6">
      <section aria-label={t('earthTitle')} className="card grid gap-5 p-5">
        <div className="text-center">
          <p className="num text-[2.75rem] leading-none font-bold">{count(stepsOf(m))}</p>
          <p className="mt-2 text-secondary">{t('stepsAndKm', { d: formatDistance(t, m) })}</p>
        </div>
        <Globe part={lap(m)} label={t('earthRing')} valueText={percent} className="w-48 justify-self-center" />
        <p className="text-center text-[0.9375rem]"><span className="font-semibold">{t('earthTitle')}: {percent}</span><span className="block text-secondary">{t('earthFull', { km: count(EARTH_M / 1000), n: count(stepsOf(EARTH_M)) })}</span></p>
        {next ? (
          <div>
            <p className="mb-2 font-semibold">{t('walkNext', { name: t(next.key) })}</p>
            <div role="progressbar" aria-label={t('walkNext', { name: t(next.key) })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(next.part * 100)} className="h-3 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-hider" style={{ width: `${Math.max(3, next.part * 100)}%` }} />
            </div>
            <p className="mt-2 text-[0.9375rem] text-secondary">{t('walkLeft', { n: formatDistance(t, Math.ceil(next.at - m)) })}</p>
          </div>
        ) : <p className="text-center font-medium text-hider">{t('earthLaps', { n: Math.floor(m / EARTH_M) })}</p>}
      </section>
      <Group note={t('stepsNote')}>
        <Row title={t('stepsToday')} end={stepsOf(today) ? end(today) : <span className="text-secondary">{t('stepsNotToday')}</span>} />
        <Row title={t('stepsTotal')} hint={games ? t('stepsGames', { n: games }) : undefined} end={end(m)} />
      </Group>
    </div>
  );
}

const HOW: [LucideIcon, Key, Key][] = [[MapPin, 'stepsHow1', 'stepsHow1b'], [Footprints, 'stepsHow2', 'stepsHow2b'], [Smartphone, 'stepsHow3', 'stepsHow3b']];

function HowCounted() {
  const { t } = useT();
  return <Group title={t('stepsHow')}>{HOW.map(([Icon, title, body]) => <Row key={title} icon={<Icon size={18} aria-hidden />} title={t(title)} hint={t(body)} />)}</Group>;
}

/** What was just reached and what comes next, not the whole list up to the end of the Earth. */
function Goals({ m }: { m: number }) {
  const { t } = useT();
  const at = WALKS.findIndex(([, d]) => d > m);
  const from = at < 0 ? WALKS.length - 4 : Math.max(0, at - 1);
  return (
    <section>
      <h2 className="mb-2 px-4 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('goals')}</h2>
      <ol className="card divide-y divide-divider">
        {WALKS.slice(from, from + 4).map(([key, d]) => {
          const done = m >= d;
          return (
            <li key={key} className="flex min-h-14 items-center gap-3.5 px-4 py-2">
              <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full ${done ? 'bg-success text-ink' : key === WALKS[at]?.[0] ? 'border-2 border-hider' : 'border-2 border-white/40'}`}>{done && <Check size={17} strokeWidth={3} />}</span>
              <span className="flex-1 font-medium">{t(key)}{done && <span className="sr-only">, {t('goalDone')}</span>}</span>
              <span className="num text-[0.9375rem] text-secondary">{formatDistance(t, d)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
