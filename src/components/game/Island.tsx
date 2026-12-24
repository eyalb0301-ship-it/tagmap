'use client';

import { AnimatePresence, motion } from 'framer-motion';
import type { PlayerView } from '@/engine';
import { clock as fmt, useT } from '@/i18n';
import { useClock } from '@/lib/hooks';
import { spring } from '../ui/motion';
import { phase, useCountdownTicks, type AlertTone, type IslandAlert } from './alerts';

const DOT: Record<AlertTone, string> = {
  neutral: 'bg-primary', red: 'bg-seeker', cyan: 'bg-hider', amber: 'bg-mission', orange: 'bg-warning', green: 'bg-success', purple: 'bg-powerup',
};

/** Status pill at the top of the map. Grows to carry an alert, then settles back. */
export function Island({ v, clock, alert }: { v: PlayerView; clock: () => number; alert: IslandAlert | null }) {
  const { t } = useT();
  const until = v.status === 'head_start' ? v.huntStartsAt! : v.endsAt!;
  const p = phase(v);
  const deadline = p.key === 'phase_mission' && v.mission?.status === 'pending' ? v.mission.deadlineAt : null;
  const now = useClock(clock, (n) => `${Math.ceil((until - n) / 1000)}|${until - n < 60_000}|${deadline && Math.ceil((deadline - n) / 1000)}`);
  useCountdownTicks(v, clock);
  const missionLeft = deadline && deadline - now;
  const low = v.status === 'active' && until - now < 60_000;
  return (
    <motion.div layout transition={spring} style={{ borderRadius: 26 }} className="glass-strong pointer-events-auto w-fit max-w-[min(23rem,100%)] overflow-hidden">
      <motion.div layout="position" transition={spring} className="flex h-[3.25rem] items-center justify-center gap-3.5 px-5">
        <span className="flex items-center gap-1.5 text-[0.8125rem] font-semibold whitespace-nowrap text-primary">
          <span className={`size-2 rounded-full ${DOT[p.tone]}`} />
          {t(p.key)}
          {missionLeft !== null && <span className="num text-mission">{fmt(missionLeft)}</span>}
        </span>
        <time role="timer" dir="ltr" className={`num text-[1.625rem] leading-none font-bold tracking-tight ${low ? 'text-seeker' : ''}`}>{fmt(until - now)}</time>
        <span className="flex items-baseline gap-1 text-[0.8125rem] font-semibold whitespace-nowrap text-secondary">
          {t('hidersLeft')}
          <span className="num text-[1.0625rem] font-bold text-hider">{v.hidersLeft}</span>
        </span>
      </motion.div>
      <AnimatePresence mode="popLayout" initial={false}>
        {alert && (
          <motion.div
            key={alert.key}
            layout="position"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={spring}
            role={alert.urgent ? 'alert' : 'status'}
            className="flex items-start gap-3 border-t border-divider px-5 pt-3 pb-3.5"
          >
            <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${DOT[alert.tone]}`} />
            <span>
              <span className="block leading-snug font-semibold">{alert.title}</span>
              {alert.body && <span className="num block text-[0.9375rem] text-secondary">{alert.body}</span>}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
