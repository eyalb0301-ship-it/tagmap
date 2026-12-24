'use client';

import { Download, Footprints, ShieldCheck, Trash2, TrendingUp, Video } from 'lucide-react';
import { useState } from 'react';
import { errorKey, useT } from '@/i18n';
import { api, forgetSession, hasSession } from '@/lib/api';
import { useProfile } from '@/lib/useProfile';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { useWalk } from '@/store/walk';
import { toast } from '@/store/toasts';
import { Group, RowButton, RowSwitch } from '../ui/controls';
import { Screen } from '../ui/Screen';
import { Confirm } from '../ui/Sheet';

export function PrivacyScreen() {
  const { t } = useT();
  const { s, profile: p, update } = useProfile();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const local = () => {
    const { set: _a, ...settings } = useSettings.getState();
    const { nickname, age, demoReplays } = useSession.getState();
    const { totalM, games, day } = useWalk.getState();
    return { settings, nickname, ageCheck: age, demoReplays, walked: { totalM, games, day } };
  };
  const guard = async (job: () => Promise<void>) => {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      toast(t(errorKey((e as { code?: string }).code ?? 'server')), 'bad');
    }
    setBusy(false);
  };
  const download = () => guard(async () => {
    const server = (await hasSession()) ? await api('GET', '/api/me') : null;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ server, thisDevice: local() }, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'tagmap-my-data.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  const wipe = () => guard(async () => {
    // The server goes first. If it fails, the device keeps the key needed to try again.
    if (await hasSession()) await api('DELETE', '/api/me');
    await forgetSession();
    useSession.getState().wipe();
    useWalk.getState().wipe();
    toast(t('deleted'), 'good');
    setTimeout(() => location.assign('/'), 900);
  });
  const off = !p;
  return (
    <Screen title={t('privacy')} back="/settings">
      <Group>
        <div className="flex gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-[0.625rem] bg-success/20 text-success"><ShieldCheck size={19} aria-hidden /></span>
          <div><h2 className="text-base font-semibold tracking-normal">{t('privacyNecessary')}</h2><p className="mt-1 text-[0.9375rem] text-secondary">{t('privacyNecessaryBody')}</p></div>
        </div>
      </Group>
      <Group title={t('privacyOptional')} note={s.state === 'none' ? t('noAccount') : s.state === 'error' ? t(errorKey(s.code)) : undefined}>
        <RowSwitch icon={<TrendingUp size={18} aria-hidden />} title={t('optStats')} hint={t('optStatsHint')} disabled={off} checked={p?.optInStats ?? false} onChange={(x) => void update({ optInStats: x })} />
        <RowSwitch icon={<Video size={18} aria-hidden />} title={t('optReplays')} hint={t('optReplaysHint')} disabled={off} checked={p?.optInReplays ?? false} onChange={(x) => void update({ optInReplays: x })} />
        <RowSwitch icon={<Footprints size={18} aria-hidden />} title={t('optCommunity')} hint={t('optCommunityHint')} disabled={off} checked={p?.optInCommunity ?? false} onChange={(x) => void update({ optInCommunity: x })} />
        {p && (p.optInStats || p.optInReplays || p.optInCommunity) && <RowButton title={t('onlyNecessary')} onClick={() => void update({ optInStats: false, optInReplays: false, optInCommunity: false })} />}
      </Group>
      <Group>
        <RowButton icon={<Download size={18} aria-hidden />} title={t('download')} disabled={busy} onClick={() => void download()} />
        <RowButton danger icon={<Trash2 size={18} aria-hidden />} title={t('deleteAccount')} disabled={busy} onClick={() => setAsk(true)} />
      </Group>
      <Confirm open={ask} onClose={() => setAsk(false)} title={t('deleteAccount')} body={t('deleteConfirm')} action={t('deleteAccount')} onConfirm={() => void wipe()} />
    </Screen>
  );
}
