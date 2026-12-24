'use client';

import { Bot, Map as MapIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clock, errorKey, useT } from '@/i18n';
import { api, ApiFailure, hasSession } from '@/lib/api';
import type { ReplayMeta } from '@/lib/contracts';
import { useSession } from '@/store/session';
import { Group, RowLink, Skeleton } from '../ui/controls';
import { Screen } from '../ui/Screen';

export function ReplaysScreen() {
  const { t, lang } = useT();
  const demo = useSession((s) => s.demoReplays);
  const [server, setServer] = useState<ReplayMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    hasSession().then((ok) => (ok ? api<ReplayMeta[]>('GET', '/api/replays') : [])).then(setServer).catch((e: ApiFailure) => { setServer([]); setError(e.code); });
  }, []);
  const mine = new Set(demo.map((d) => d.lobbyId));
  const all = [...demo, ...(server ?? [])].sort((a, b) => b.startedAt - a.startedAt);
  return (
    <Screen title={t('replays')} back="/profile">
      <p className="-mt-3 px-1 text-secondary">{t('replaysKept')}</p>
      {error && <p role="alert" className="card p-4">{t(errorKey(error))}</p>}
      {server === null && !all.length ? <Skeleton className="h-32" /> : !all.length ? <p className="card p-5">{t('replaysEmpty')}</p> : (
        <Group>
          {all.map((r) => (
            <RowLink
              key={`${r.lobbyId}-${r.round}`} href={`/replays/view?id=${r.lobbyId}&round=${r.round}`}
              icon={mine.has(r.lobbyId) ? <Bot size={18} aria-hidden /> : <MapIcon size={18} aria-hidden />}
              title={<>{mine.has(r.lobbyId) ? t('replayDemo') : t('replayRound', { n: r.round })}{r.winner && <span className={`ms-2 text-[0.875rem] ${r.winner === 'hider' ? 'text-hider' : 'text-[#ff8076]'}`}>{t(r.winner === 'hider' ? 'replayWinHider' : 'replayWinSeeker')}</span>}</>}
              hint={`${new Date(r.startedAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' })} · ${t('players')} ${r.players.length}`}
              end={r.endedAt ? <span dir="ltr" className="num text-secondary">{clock(r.endedAt - r.startedAt)}</span> : undefined}
            />
          ))}
        </Group>
      )}
    </Screen>
  );
}
