'use client';

import { BatteryLow, Copy, Crown, Map as MapIcon, MapPin, QrCode, Satellite, Share2, Shuffle, SunMedium, UserMinus } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { minSeekers, type GameAction, type GameConfig, type Role } from '@/engine';
import { errorKey, formatDistance, useT } from '@/i18n';
import { useGpsCheck, useLowBattery } from '@/lib/hooks';
import { copyText } from '@/lib/share';
import { openLocationPrompt, useLocationAccess } from '@/store/location';
import { toast } from '@/store/toasts';
import type { GameSource } from '../game/types';
import { ChatButton } from '../chat/ChatButton';
import { Button } from '../ui/Button';
import { Group, Row, RowButton, Segmented } from '../ui/controls';
import { GpsMeter } from '../ui/GpsMeter';
import { LocationPrompt } from '../ui/LocationPrompt';
import { Screen } from '../ui/Screen';
import { Confirm, Sheet } from '../ui/Sheet';
import { AreaEditor, AreaPreview } from './AreaMap';
import { Presets, RuleRows } from './Rules';

export function Lobby({ src }: { src: GameSource }) {
  const { t } = useT();
  const { view: v } = src;
  const host = v.me?.isHost ?? false;
  const [draft, setDraft] = useState<GameConfig | null>(null);
  const [editing, setEditing] = useState(false);
  const [qr, setQr] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [kick, setKick] = useState<{ id: string; nickname: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const access = useLocationAccess((s) => s.access);
  const c = draft ?? v.config;

  const run = async (a: GameAction) => {
    try {
      await src.act(a);
      return true;
    } catch (e) {
      toast(t(errorKey((e as { code?: string }).code ?? 'server')), 'bad');
      return false;
    }
  };
  const runRef = useRef(run);
  runRef.current = run;
  // Sliders fire constantly, so changes show at once and are sent when the hand rests.
  useEffect(() => {
    if (!draft) return;
    const id = setTimeout(async () => {
      await runRef.current({ type: 'configure', config: draft });
      setDraft((d) => (d === draft ? null : d));
    }, 450);
    return () => clearTimeout(id);
  }, [draft]);
  const size = c.outline ? t('wholeVillage') : `${t('radius')} ${formatDistance(t, c.radiusM)}`;
  const patch = (p: Partial<GameConfig>, keepName = false) => setDraft({ ...c, ...p, ...(keepName ? {} : { presetName: 'custom' }) });

  if (editing) return <AreaEditor config={c} link={`${location.origin}/j/${v.code}`} onCancel={() => setEditing(false)} onDone={(x) => { setDraft(x); setEditing(false); }} />;

  const link = typeof location === 'undefined' ? '' : `${location.origin}/j/${v.code}`;
  const copy = async () => {
    if (await copyText(link)) toast(t('copied'), 'good');
    else setQr(true);
  };
  const share = async () => {
    const text = t('inviteText', { code: v.code });
    try {
      if (navigator.share) return await navigator.share({ title: 'TagMap', text, url: link });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    await copy();
  };
  const n = { hider: v.players.filter((p) => p.role === 'hider').length, seeker: v.players.filter((p) => p.role === 'seeker').length };
  // Seekers nobody chose are drawn when the round starts.
  const missing = minSeekers(v.players.length) - n.seeker;
  const ready = v.players.length > 1 && n.hider > 0;

  return (
    <Screen title={t('lobbyTitle')} back={() => setLeaving(true)} aside={src.chat && <ChatButton {...src.chat} wide />}>
      <section className="card p-5 text-center">
        <p className="text-[0.9375rem] text-secondary">{t('codeLabel')}</p>
        <button type="button" onClick={copy} dir="ltr" aria-label={`${v.code}. ${t('copyLink')}`} className="num my-1 text-[2.875rem] leading-tight font-bold tracking-[0.16em] ps-[0.16em]">{v.code}</button>
        <Button look="primary" className="mt-2 w-full" onClick={share}><Share2 size={19} aria-hidden />{t('shareInvite')}</Button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button className="px-3! text-[0.9375rem]! whitespace-nowrap" onClick={copy}><Copy size={18} aria-hidden />{t('copyLink')}</Button>
          <Button className="px-3! text-[0.9375rem]! whitespace-nowrap" onClick={() => setQr(true)}><QrCode size={18} aria-hidden />{t('showQr')}</Button>
        </div>
      </section>

      <Group
        title={`${t('players')} · ${t('playersCount', { n: v.players.length, max: c.maxPlayers })}`}
        action={host && v.players.length > 1 ? <button type="button" onClick={() => void run({ type: 'auto_balance' })} className="-my-2 flex min-h-11 items-center gap-1.5 text-[0.9375rem] font-semibold text-hider"><Shuffle size={16} aria-hidden />{t('autoBalance')}</button> : undefined}
        note={v.players.length > 1 && missing > 0 ? t(missing === 1 ? 'drawOne' : 'drawTwo') : undefined}
      >
        {v.players.map((p) => {
          const mine = p.id === v.me?.id;
          return (
            <div key={p.id} className="flex min-h-16 items-center gap-2 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate font-medium">{p.isHost && <Crown size={16} aria-label={t('host')} className="shrink-0 text-mission" />}{p.nickname}</span>
                {(mine || p.away) && <span className="text-[0.875rem] text-secondary">{t(mine ? 'you' : 'offline')}</span>}
              </span>
              {host || mine ? (
                <Segmented<Role>
                  label={p.nickname} value={p.role} onChange={(role) => void run({ type: 'set_role', userId: p.id, role })} className="w-44 shrink-0"
                  options={[{ value: 'hider', label: t('hider'), tone: 'hider' }, { value: 'seeker', label: t('seeker'), tone: 'seeker' }]}
                />
              ) : <span className={`text-[0.9375rem] font-semibold ${p.role === 'hider' ? 'text-hider' : 'text-[#ff8076]'}`}>{t(p.role)}</span>}
              {host && !mine && <button type="button" aria-label={t('kick', { name: p.nickname })} onClick={() => setKick(p)} className="-me-2 grid size-11 shrink-0 place-items-center text-secondary"><UserMinus size={18} /></button>}
            </div>
          );
        })}
      </Group>

      <Group title={t('area')}>
        <AreaPreview config={c} />
        {host
          ? <RowButton icon={<MapIcon size={18} />} title={t('editArea')} hint={`${size} · ${t('zones')} ${c.zones.length}`} onClick={() => setEditing(true)} />
          : <Row title={size} />}
      </Group>

      {host && <Presets config={c} apply={(p) => patch(p, true)} />}

      <Group title={t('rules')} note={t('whoSees')}>
        <RuleRows config={c} patch={patch} disabled={!host} minPlayers={v.players.length} />
      </Group>

      <GpsCard key={access} access={access} />

      <div className="grid gap-3">
        {!ready && <p className="text-center text-[0.9375rem] text-secondary">{t('needTeams')}</p>}
        {host ? (
          <Button
            look="primary" size="lg" disabled={!ready || starting}
            onClick={async () => {
              setStarting(true);
              // Send the last edit first, or the round would start on old settings.
              if (!draft || (await run({ type: 'configure', config: draft }))) await run({ type: 'start' });
              setStarting(false);
            }}
          >
            {t('start')}
          </Button>
        ) : ready && <p role="status" className="glass rounded-full py-4 text-center font-semibold">{t('waitingHost')}</p>}
      </div>

      <Sheet open={qr} onClose={() => setQr(false)} title={t('qrHint')}>
        <div className="grid justify-items-center gap-4 py-4">
          <div className="rounded-[1.75rem] bg-white p-5"><QRCodeSVG value={link} size={232} level="M" title={link} /></div>
          <p dir="ltr" className="num text-[2rem] font-bold tracking-[0.16em]">{v.code}</p>
          <Button className="w-full" onClick={copy}><Copy size={18} aria-hidden /><span dir="ltr" className="truncate text-[0.9375rem]">{link}</span></Button>
        </div>
      </Sheet>
      <LocationPrompt auto link={link} />
      <Confirm open={leaving} onClose={() => setLeaving(false)} title={t('leave')} body={t('leaveConfirm')} action={t('leave')} onConfirm={src.leave} />
      <Confirm open={!!kick} onClose={() => setKick(null)} title={t('kick', { name: kick?.nickname ?? '' })} action={t('kick', { name: kick?.nickname ?? '' })} onConfirm={() => kick && void run({ type: 'kick', userId: kick.id })} />
    </Screen>
  );
}

/** Lets everyone settle the permission prompt before the clock is running. The position stays on the phone. */
function GpsCard({ access }: { access: string }) {
  const { t } = useT();
  const [test, setTest] = useState(access === 'denied');
  // Once allowed, the check runs by itself.
  const { status, accuracy } = useGpsCheck(test || access === 'granted');
  const battery = useLowBattery();
  return (
    <section className="card grid gap-3 p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold tracking-normal"><SunMedium size={20} className="text-warning" aria-hidden />{t('gpsNoticeTitle')}</h2>
      <p className="text-[0.9375rem] text-secondary">{t('gpsNotice')}</p>
      {battery !== null && <p role="status" className="flex items-center gap-2 font-medium text-warning"><BatteryLow size={18} className="shrink-0" aria-hidden />{t('batteryLow', { n: battery })}</p>}
      {status !== 'idle'
        ? <div role="status">{status === 'ok' || status === 'weak' ? <GpsMeter accuracy={accuracy} detail /> : <p className="flex items-center gap-2 font-medium text-warning"><Satellite size={18} className="shrink-0" aria-hidden />{t(`gps_${status}`)}</p>}</div>
        : <Button size="sm" onClick={() => setTest(true)}><Satellite size={18} aria-hidden />{t('gpsCheck')}</Button>}
      {status === 'denied' && <Button size="sm" onClick={() => openLocationPrompt(true)}><MapPin size={18} aria-hidden />{t('locAllow')}</Button>}
    </section>
  );
}
