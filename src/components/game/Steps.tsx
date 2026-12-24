'use client';

import { Crown, Footprints } from 'lucide-react';
import type { PlayerView } from '@/engine';
import { formatDistance, useT } from '@/i18n';
import { count, earthPercent, rankSteps, stepsOf, type Walker } from '@/lib/steps';
import { Group, Row } from '../ui/controls';

function Ranking({ walkers, me, about }: { walkers: Walker[]; me?: string; about?: boolean }) {
  const { t } = useT();
  const { rows, top } = rankSteps(walkers);
  return (
    <Group title={t('stepsRank')} note={about ? t('stepsAbout') : undefined}>
      {rows.map((w, i) => (
        <Row
          key={w.id}
          icon={w === top ? <Crown size={18} className="text-mission" role="img" aria-label={t('stepsTop')} /> : <span className="num text-[0.9375rem] font-semibold text-secondary">{i + 1}</span>}
          title={<>{w.name || t('you')}{w.id === me && w.name && w.name !== t('you') && <span className="text-secondary"> ({t('you')})</span>}</>}
          hint={w === top ? t('stepsTop') : undefined}
          end={<span className="num font-semibold">{count(w.steps)}{about && w.id !== me && w.steps > 0 ? '+' : ''}</span>}
        />
      ))}
    </Group>
  );
}

function Mine({ m }: { m: number }) {
  const { t } = useT();
  return (
    <section aria-label={t('stepsMine')} className="card flex items-center gap-4 p-4">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-hider-glow text-hider"><Footprints size={22} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[0.875rem] text-secondary">{t('stepsMine')}</p>
        <p className="num text-[1.5rem] leading-tight font-bold">{t('stepsN', { n: count(stepsOf(m)) })}</p>
      </div>
      <p className="num text-end text-[0.9375rem] text-secondary">{formatDistance(t, m)}{m > 0 && <span className="block">{t('earthOf', { p: earthPercent(m) })}</span>}</p>
    </section>
  );
}

/** In the pulled-up menu during a round. Others appear in whole hundreds, see `walkedM` in the view. */
export function LiveSteps({ v }: { v: PlayerView }) {
  const mine = v.me?.stats.distanceM ?? 0;
  return (
    <>
      {v.me && <Mine m={mine} />}
      <Ranking about me={v.me?.id} walkers={v.players.map((p) => ({ id: p.id, name: p.nickname, steps: stepsOf(p.id === v.me?.id ? mine : (p.walkedM ?? 0)) }))} />
    </>
  );
}

export function FinalSteps({ v }: { v: PlayerView }) {
  const rows = v.summary ?? [];
  const mine = rows.find((r) => r.id === v.me?.id);
  return (
    <>
      {mine && <Mine m={mine.distanceM} />}
      <Ranking me={v.me?.id} walkers={rows.map((r) => ({ id: r.id, name: r.nickname, steps: stepsOf(r.distanceM) }))} />
    </>
  );
}
