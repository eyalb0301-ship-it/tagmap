'use client';

import { Crown, LogOut, Snowflake, UserMinus, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import type { PlayerView } from '@/engine';
import { useT } from '@/i18n';
import { Button } from '../ui/Button';
import { press } from '../ui/motion';
import { Sheet } from '../ui/Sheet';

export function PlayersButton({ n, onOpen }: { n: number; onOpen: () => void }) {
  const { t } = useT();
  const label = t('playersOpen', { n });
  return (
    <motion.button type="button" {...press} onClick={onOpen} aria-label={label} title={label} aria-haspopup="dialog" className="glass pointer-events-auto flex h-11 min-w-14 items-center justify-center gap-1.5 rounded-full px-3.5 font-semibold">
      <Users size={18} aria-hidden /><span className="num">{n}</span>
    </motion.button>
  );
}

const Badge = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.8125rem] leading-none font-bold whitespace-nowrap ${className}`}>{children}</span>
);

/** Names, sides and states only. Where anyone is never comes into it, and the server does not send it to hiders in the first place. */
export function PlayersSheet({ open, onClose, v, onKick, onLeave }: {
  open: boolean; onClose: () => void; v: PlayerView; onKick?: (id: string, name: string) => void; onLeave: () => void;
}) {
  const { t } = useT();
  return (
    <Sheet
      open={open} onClose={onClose} title={t('playersInGame')}
      footer={<div className="px-5 pt-3"><Button look="danger" className="w-full" onClick={onLeave}><LogOut size={18} className="rtl:-scale-x-100" aria-hidden />{t('leave')}</Button></div>}
    >
      <List v={v} onKick={onKick} />
    </Sheet>
  );
}

function List({ v, onKick }: { v: PlayerView; onKick?: (id: string, name: string) => void }) {
  const { t } = useT();
  const caught = v.players.filter((p) => p.isCaught).length;
  const totals = [
    [t('hidersFree'), v.hidersLeft, 'text-hider'],
    [t('hidersCaught'), caught, 'text-primary'],
    [t('catchers'), v.players.filter((p) => p.role === 'seeker').length, 'text-[#ff8076]'],
  ] as const;
  return (
    <div className="grid gap-4 pt-1 pb-4">
      <dl className="grid grid-cols-3 gap-2 text-center">
        {totals.map(([label, n, color]) => (
          <div key={label} className="flex flex-col-reverse justify-end rounded-2xl bg-control px-1 py-3">
            <dt className="text-[0.8125rem] text-secondary">{label}</dt>
            <dd className={`num text-[1.375rem] leading-tight font-bold ${color}`}>{n}</dd>
          </div>
        ))}
      </dl>
      <ul className="divide-y divide-divider">
        {[...v.players].sort((a, b) => a.role.localeCompare(b.role) || a.nickname.localeCompare(b.nickname)).map((p) => {
          const mine = p.id === v.me?.id;
          return (
            <li key={p.id} className="flex min-h-14 items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-medium">
                  {p.isHost && <Crown size={16} className="shrink-0 text-mission" role="img" aria-label={t('host')} />}
                  <bdi className="truncate">{p.nickname || t('you')}</bdi>
                  {mine && p.nickname && <span className="shrink-0 text-[0.875rem] font-normal text-secondary">{t('youMark')}</span>}
                </span>
                {p.away && <span className="block text-[0.8125rem] text-secondary">{t('offline')}</span>}
              </span>
              {/* Only your own: that someone else is frozen would tell that a seeker is near them. */}
              {mine && v.me?.freeze?.phase === 'frozen' && <Badge className="bg-[#bfefff] text-ink"><Snowflake size={13} aria-hidden />{t('stateFrozen')}</Badge>}
              {p.isCaught && <Badge className="bg-control text-secondary">{t('stateCaught')}</Badge>}
              <Badge className={p.role === 'hider' ? 'bg-hider text-ink' : 'bg-seeker text-ink'}>{t(p.role === 'hider' ? 'runner' : 'catcher')}</Badge>
              {onKick && !mine && <button type="button" aria-label={t('kick', { name: p.nickname })} onClick={() => onKick(p.id, p.nickname)} className="-me-2 grid size-11 shrink-0 place-items-center text-secondary"><UserMinus size={18} /></button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
