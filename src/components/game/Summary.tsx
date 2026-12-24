'use client';

import { motion } from 'framer-motion';
import { Hand, Home, RotateCcw, SlidersHorizontal, Trophy, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clock, errorKey, formatDistance, useT, type Key } from '@/i18n';
import { cue } from '@/lib/sound';
import { toast } from '@/store/toasts';
import { ChatButton } from '../chat/ChatButton';
import { Button, ButtonLink } from '../ui/Button';
import { Group, Row } from '../ui/controls';
import { spring } from '../ui/motion';
import { FinalSteps } from './Steps';
import type { GameSource } from './types';

export function Summary({ src }: { src: GameSource }) {
  const { t } = useT();
  const { view: v, demo } = src;
  const [busy, setBusy] = useState(false);
  // The event feed goes away together with the map, so the closing sound is played here.
  useEffect(() => cue('round_ended'), []);
  const rows = v.summary ?? [];
  const mine = rows.find((r) => r.id === v.me?.id);
  const hiderWin = v.winner === 'hider';
  const start = v.huntStartsAt ?? v.startedAt ?? 0;
  const catches = v.events.filter((e) => e.type === 'catch');
  const survived = mine?.initialRole === 'hider' && !mine.isCaught && hiderWin;
  const color = v.winner === null ? '' : hiderWin ? 'text-hider' : 'text-seeker';
  const glow = v.winner === null ? 'transparent' : hiderWin ? 'var(--hider-glow)' : 'var(--seeker-glow)';

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-safe pt-safe pb-safe" style={{ background: `radial-gradient(34rem 22rem at 50% 0, ${glow}, transparent)` }}>
      {src.chat && <div className="-mb-17 flex h-14 items-center justify-end"><ChatButton {...src.chat} wide /></div>}
      <motion.header initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className="pt-14 text-center">
        <Trophy size={46} strokeWidth={1.7} aria-hidden className={`mx-auto mb-4 ${color}`} />
        <h1 className={`text-[2.5rem] font-bold ${color}`}>{t(v.winner === null ? 'noWinner' : hiderWin ? 'wonHiders' : 'wonSeekers')}</h1>
        <p className="mt-2 text-secondary">{t(`end_${v.endReason ?? 'host_ended'}` as Key, { n: v.hidersLeft })}</p>
        {survived && <p className="mt-1 font-semibold">{t('youSurvived')}</p>}
      </motion.header>

      {mine && (
        <dl className="grid grid-cols-4 gap-2 text-center">
          {([['distance', formatDistance(t, mine.distanceM)], ['catches', mine.catches], ['missionsDone', mine.missions], ['powerupsUsed', mine.powerupsUsed]] as const).map(([k, val]) => (
            <div key={k} className="card flex flex-col-reverse justify-end px-1 py-3.5">
              <dt className="text-[0.8125rem] text-secondary">{t(k)}</dt>
              <dd className="num text-[1.1875rem] font-bold">{val}</dd>
            </div>
          ))}
        </dl>
      )}

      <FinalSteps v={v} />

      <Group title={t('timeline')}>
        {catches.length === 0 && <Row title={t('noCatches')} />}
        {catches.map((e) => (
          <Row key={e.id} icon={<Hand size={18} className="text-seeker" aria-hidden />} title={t('ev_catch', { name: e.data.name || t('you'), target: e.data.target || t('you') })} end={<span dir="ltr" className="num text-secondary">{clock(e.at - start)}</span>} />
        ))}
      </Group>

      <Group title={t('players')}>
        {[...rows].sort((a, b) => b.catches - a.catches || Number(a.isCaught) - Number(b.isCaught)).map((r) => (
          <Row
            key={r.id}
            title={<>{r.nickname || t('you')} <span className={`text-[0.875rem] font-semibold ${r.initialRole === 'hider' ? 'text-hider' : 'text-[#ff8076]'}`}>{t(r.initialRole)}</span></>}
            hint={[formatDistance(t, r.distanceM), `${t('catches')} ${r.catches}`, `${t('missionsDone')} ${r.missions}`, `${t('powerupsUsed')} ${r.powerupsUsed}`].join(' · ')}
            end={r.initialRole === 'hider' ? <span className="text-end text-[0.8125rem] text-secondary">{t('survivedFor')}<span dir="ltr" className="num block text-[0.9375rem] font-semibold text-primary">{clock((r.caughtAt ?? v.endedAt ?? start) - start)}</span></span> : undefined}
          />
        ))}
      </Group>

      <div className="mt-auto grid gap-2.5 pt-2">
        {demo || v.me?.isHost ? (
          <Button
            look="primary" size="lg" disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await src.rematch();
              } catch (e) {
                toast(t(errorKey((e as { code?: string }).code ?? 'server')), 'bad');
              }
              setBusy(false);
            }}
          >
            <RotateCcw size={20} aria-hidden />{t('rematch')}
          </Button>
        ) : <p className="py-3 text-center text-secondary">{t('waitingRematch')}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          {src.replayHref && <ButtonLink href={src.replayHref}><Video size={19} aria-hidden />{t('replays')}</ButtonLink>}
          {demo ? <Button onClick={demo.setup}><SlidersHorizontal size={19} aria-hidden />{t('newDemo')}</Button> : <Button onClick={src.leave}><Home size={19} aria-hidden />{t('home')}</Button>}
        </div>
        {demo && <ButtonLink look="plain" href="/">{t('home')}</ButtonLink>}
      </div>
    </main>
  );
}
