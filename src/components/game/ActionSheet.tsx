'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Hand, Rabbit, Radar, Snowflake, Zap, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode, type Ref } from 'react';
import type { PlayerPowerup, PlayerView } from '@/engine';
import { useT } from '@/i18n';
import { useClock } from '@/lib/hooks';
import { press, spring } from '../ui/motion';
import { POWERUP_UI } from './powerups';

interface Props {
  v: PlayerView;
  clock: () => number;
  innerRef: Ref<HTMLDivElement>;
  onReveal: () => void;
  onFreeze: () => void;
  onCatch: () => void;
  onPowerup: (p: PlayerPowerup) => void;
  sprint?: { on: boolean; set: (v: boolean) => void };
  /** Revealed when the sheet is pulled up. */
  details: ReactNode;
}

export function ActionSheet({ v, clock, innerRef, onReveal, onFreeze, onCatch, onPowerup, sprint, details }: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const me = v.me;
  const a = v.abilities;
  const live = v.status === 'active';
  return (
    <motion.section
      ref={innerRef}
      onPanEnd={(_, i) => {
        if (Math.abs(i.offset.y) > 30) setOpen(i.offset.y < 0);
      }}
      className="glass pointer-events-auto w-full max-w-md touch-none rounded-[1.75rem] pb-4"
    >
      <button type="button" aria-expanded={open} aria-label={t(open ? 'collapseSheet' : 'expandSheet')} onClick={() => setOpen(!open)} className="grid h-7 w-full place-items-center">
        <span className="h-[5px] w-9 rounded-full bg-white/25" />
      </button>

      <div className="grid gap-3.5 px-4">
        {me?.role === 'seeker' && a && (
          <div className="grid grid-cols-3 gap-2.5">
            <Ability icon={Radar} label={t('reveal')} tag={a.revealBoosts > 0 ? t('boosted') : undefined} readyAt={a.revealReadyAt} total={a.revealCooldownS} clock={clock} disabled={!live} onClick={onReveal} />
            <Ability icon={Snowflake} label={t('freeze')} readyAt={a.freezeReadyAt} total={a.freezeCooldownS} clock={clock} disabled={!live} onClick={onFreeze} />
            <Ability icon={Hand} label={t('catch')} solid readyAt={0} total={1} clock={clock} disabled={!live} onClick={onCatch} />
          </div>
        )}
        {me?.role === 'hider' && (
          <div className="flex items-center gap-3">
            <Stamina value={me.stamina} running={me.isRunning} ward={me.wardActive} />
            {sprint && (
              <motion.button
                type="button" {...press} aria-pressed={sprint.on} onClick={() => sprint.set(!sprint.on)}
                className={`flex min-h-12 items-center gap-1.5 rounded-full px-4 font-semibold ${sprint.on ? 'bg-hider text-ink' : 'bg-control'}`}
              >
                <Rabbit size={20} aria-hidden />{t('sprint')}
              </motion.button>
            )}
          </div>
        )}
        {me?.role === 'seeker' && sprint && (
          <motion.button type="button" {...press} aria-pressed={sprint.on} onClick={() => sprint.set(!sprint.on)} className={`flex min-h-11 items-center justify-center gap-1.5 rounded-full font-semibold ${sprint.on ? 'bg-primary text-ink' : 'bg-control'}`}>
            <Rabbit size={20} aria-hidden />{t('sprint')}
          </motion.button>
        )}
        {me && v.config.powerupsEnabled && <Tray items={v.powerups} onPick={onPowerup} />}
        {!me && <p className="py-1 text-center font-medium text-secondary">{t('roleSpectateHint')}</p>}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
            <div className="scroll-quiet max-h-[46dvh] touch-pan-y overflow-y-auto px-4 pt-4" onPointerDownCapture={(e) => e.stopPropagation()}>{details}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

const R = 45;
const C = 2 * Math.PI * R;

function Ability({ icon: Icon, label, tag, readyAt, total, clock, disabled, solid, onClick }: {
  icon: LucideIcon; label: string; tag?: string; readyAt: number; total: number; clock: () => number; disabled: boolean; solid?: boolean; onClick: () => void;
}) {
  const { t } = useT();
  // The ring moves while it refills. Ready buttons have nothing to redraw.
  const left = Math.max(0, readyAt - useClock(clock, (n) => Math.max(0, readyAt - n)));
  const wait = left > 0;
  return (
    <motion.button
      type="button" {...press} onClick={onClick} disabled={disabled || wait}
      aria-label={wait ? t('readyIn', { action: label, n: Math.ceil(left / 1000) }) : label}
      className="flex flex-col items-center gap-1.5 disabled:opacity-90"
    >
      <span className={`relative grid size-[4.25rem] place-items-center rounded-full transition-colors ${solid ? 'bg-seeker text-ink' : wait ? 'bg-control text-secondary' : 'bg-seeker-glow text-primary'} ${disabled ? 'opacity-45' : ''}`}>
        {!solid && (
          <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 -rotate-90">
            <circle cx="50" cy="50" r={R} fill="none" stroke="var(--seeker-red)" strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * Math.min(1, left / (total * 1000))} />
          </svg>
        )}
        {wait ? <span className="num text-xl font-bold">{Math.ceil(left / 1000)}</span> : <Icon size={28} strokeWidth={2.2} />}
      </span>
      <span className="text-[0.9375rem] font-semibold">{tag && !wait ? <span className="text-powerup">{tag}</span> : label}</span>
    </motion.button>
  );
}

function Stamina({ value, running, ward }: { value: number; running: boolean; ward: boolean }) {
  const { t } = useT();
  const low = value < 30;
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[0.9375rem] font-semibold">
        <span className="flex items-center gap-1.5"><Zap size={16} aria-hidden className={low ? 'text-warning' : 'text-hider'} />{running ? t('running') : t('stamina')}</span>
        {ward ? <span className="text-success">{t('wardOn')}</span> : <span className="num text-secondary">{Math.round(value)}%</span>}
      </div>
      <div role="meter" aria-label={t('stamina')} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-full bg-white/12">
        <div className={`h-full origin-right rounded-full transition-[scale,background-color] duration-200 ltr:origin-left ${low ? 'bg-warning' : 'bg-hider'}`} style={{ scale: `${value / 100} 1` }} />
      </div>
    </div>
  );
}

function Tray({ items, onPick }: { items: PlayerPowerup[]; onPick: (p: PlayerPowerup) => void }) {
  const { t } = useT();
  if (!items.length) return <p className="px-1 text-[0.9375rem] text-secondary">{t('emptyTray')}</p>;
  return (
    <ul aria-label={t('yourPowerups')} className="scroll-quiet -mx-4 flex gap-2 overflow-x-auto px-4">
      <AnimatePresence initial={false}>
        {items.map((p) => {
          const ui = POWERUP_UI[p.type];
          return (
            <motion.li key={p.id} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={spring} className="shrink-0">
              <motion.button type="button" {...press} onClick={() => onPick(p)} className="flex min-h-12 items-center gap-2 rounded-full bg-powerup/22 ps-3.5 pe-4 text-[0.9375rem] font-semibold">
                <ui.icon size={20} aria-hidden className="text-[#dba6ff]" />{t(ui.name)}
              </motion.button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

