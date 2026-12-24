'use client';

import { LogOut, Square, Volume2, VolumeX } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PlayerView } from '@/engine';
import { clock as fmt, useT, type Key } from '@/i18n';
import { useClock } from '@/lib/hooks';
import { useSettings } from '@/store/settings';
import { LiveSteps } from './Steps';
import { Group, RowButton } from '../ui/controls';

const dot = (cls: string) => <span className={`size-4 ${cls}`} />;
const LEGEND: [Key, ReactNode][] = [
  ['legendBoundary', dot('rounded-full border-2 border-dashed border-hider')],
  ['legendReveal', dot('rounded-full border-2 border-seeker bg-seeker/30')],
  ['legendZone', <span key="z" className="size-4 rounded-sm border border-seeker bg-[repeating-linear-gradient(-45deg,#ff4b3e_0_2px,transparent_2px_5px)]" />],
  ['legendMission', dot('rounded-full border-2 border-mission bg-mission/30')],
  ['legendDrop', dot('rotate-45 scale-75 rounded-sm bg-powerup ring-2 ring-white')],
  ['legendPrints', <span key="p" className="flex gap-0.5"><span className="h-3 w-1.5 rounded-full bg-black ring-1 ring-white" /><span className="mt-1 h-3 w-1.5 rounded-full bg-black ring-1 ring-white" /></span>],
];

/** Everything in the pulled-up part of the sheet: who walked most, what the map shows, and the way out. */
export function Details({ v, clock, onLeave, onEnd }: { v: PlayerView; clock: () => number; onLeave: () => void; onEnd?: () => void }) {
  const { t } = useT();
  const { sound, set } = useSettings();
  const shrink = v.boundary.nextShrinkAt;
  const now = useClock(clock, (n) => shrink && Math.ceil((shrink - n) / 1000));
  return (
    <div className="grid gap-5 pb-1">
      {shrink !== null && v.status === 'active' && shrink < v.endsAt! && <p className="num text-center text-[0.9375rem] font-medium text-secondary">{t('shrinkIn', { t: fmt(shrink - now) })}</p>}
      <LiveSteps v={v} />
      <Group title={t('legend')}>
        <ul className="grid gap-x-4 gap-y-3 p-4 text-[0.9375rem]">
          {LEGEND.map(([k, swatch]) => <li key={k} className="flex items-center gap-3"><span className="grid w-6 place-items-center" aria-hidden>{swatch}</span>{t(k)}</li>)}
        </ul>
      </Group>
      <Group>
        <RowButton icon={sound ? <Volume2 size={18} /> : <VolumeX size={18} />} title={t(sound ? 'mute' : 'unmute')} onClick={() => set({ sound: !sound })} />
        {onEnd && <RowButton icon={<Square size={18} />} title={t('endRound')} onClick={onEnd} />}
        <RowButton danger icon={<LogOut size={18} />} title={t('leave')} onClick={onLeave} />
      </Group>
    </div>
  );
}
