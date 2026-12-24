'use client';

import { powerupsForRole } from '@/engine';
import { useT, type Key } from '@/i18n';
import type { DemoGame } from '@/sim/DemoGame';
import { POWERUP_UI } from '../game/powerups';
import { Button } from '../ui/Button';
import { RowSwitch } from '../ui/controls';
import { Sheet } from '../ui/Sheet';
import { useState } from 'react';

export function LabSheet({ open, onClose, game }: { open: boolean; onClose: () => void; game: DemoGame }) {
  const { t } = useT();
  const [god, setGod] = useState(game.god);
  const { lab } = game;
  const me = game.state.players.find((p) => p.id === game.humanId);
  const live = game.state.status === 'active';
  const tools: [Key, () => void, boolean][] = [
    ['labSkip', lab.skipHeadStart, game.state.status === 'head_start'],
    ['labMission', lab.mission, live],
    ['labFail', lab.failMission, live],
    ['labDrop', lab.drop, live],
    ['labBot', lab.bringBot, live],
    ...(me?.role === 'hider' ? [['labFreeze', lab.freezeMe, live] as [Key, () => void, boolean]] : []),
    ...(me?.role === 'seeker' ? [['labCooldown', lab.resetCooldowns, live] as [Key, () => void, boolean]] : []),
    ['labLast', lab.lastMinute, live],
    ['endRound', lab.endNow, true],
  ];
  return (
    <Sheet open={open} onClose={onClose} title={t('lab')} note={t('labHint')}>
      <div className="grid grid-cols-2 gap-2 py-3">
        {tools.map(([k, run, ok]) => <Button key={k} size="sm" disabled={!ok} onClick={() => { run(); onClose(); }}>{t(k)}</Button>)}
      </div>
      {me && (
        <>
          <h3 className="mt-1 mb-2 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('labGive')}</h3>
          <div className="flex flex-wrap gap-2">
            {powerupsForRole(me.role).map((p) => {
              const ui = POWERUP_UI[p];
              return <Button key={p} size="sm" onClick={() => { lab.give(p); onClose(); }}><ui.icon size={18} aria-hidden className="text-[#dba6ff]" />{t(ui.name)}</Button>;
            })}
          </div>
          <div className="card mt-4 mb-2 overflow-hidden">
            <RowSwitch title={t('labGod')} checked={god} onChange={(x) => { game.god = x; setGod(x); }} />
          </div>
        </>
      )}
    </Sheet>
  );
}
