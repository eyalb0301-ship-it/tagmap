'use client';

import { BatteryLow, Copy, Crown, Map as MapIcon, MapPin, QrCode, Satellite, Share2, Shuffle, SunMedium, Trash2, UserMinus } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { LIMITS, PRESETS, suggestedSeekers, type GameAction, type GameConfig, type PresetId, type Role } from '@/engine';
import { errorKey, formatDistance, useT } from '@/i18n';
import { api } from '@/lib/api';
import type { HostPreset } from '@/lib/contracts';
import { useGpsCheck, useLowBattery } from '@/lib/hooks';
import { copyText } from '@/lib/share';
import { openLocationPrompt, useLocationAccess } from '@/store/location';
import { toast } from '@/store/toasts';
import type { GameSource } from '../game/types';
import { ChatButton } from '../chat/ChatButton';
import { Button } from '../ui/Button';
import { Group, Row, RowButton, RowDuration, RowSlider, RowSwitch, Segmented } from '../ui/controls';
import { GpsMeter } from '../ui/GpsMeter';
import { LocationPrompt } from '../ui/LocationPrompt';
import { Screen } from '../ui/Screen';
import { Confirm, Sheet } from '../ui/Sheet';
import { AreaEditor, AreaPreview } from './AreaMap';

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

  if (editing) return <AreaEditor config={c} onCancel={() => setEditing(false)} onDone={(x) => { setDraft(x); setEditing(false); }} />;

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
  const ready = n.hider > 0 && n.seeker > 0;

  return (
    <Screen title={t('lobbyTitle')} back={() => setLeaving(true)} aside={src.chat && <ChatButton {...src.chat} wide />}>
      <section className="card p-5 text-center">
        <p className="text-[0.875rem] text-secondary">{t('codeLabel')}</p>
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
        note={host ? t('balanceHint', { n: suggestedSeekers(v.players.length) }) : undefined}
      >
        {v.players.map((p) => {
          const mine = p.id === v.me?.id;
          return (
            <div key={p.id} className="flex min-h-16 items-center gap-2 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate font-medium">{p.isHost && <Crown size={16} aria-label={t('host')} className="shrink-0 text-mission" />}{p.nickname}</span>
                {(mine || p.away) && <span className="text-[0.8125rem] text-secondary">{t(mine ? 'you' : 'offline')}</span>}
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
        <RowSlider disabled={!host} title={t('headStart')} value={c.headStartS} min={LIMITS.headStartS[0]} max={LIMITS.headStartS[1]} step={30} format={(s) => (s % 60 ? `${Math.floor(s / 60)}:30` : t('minutes', { n: s / 60 }))} onChange={(headStartS) => patch({ headStartS })} />
        <RowDuration seconds={c.durationS} onChange={host ? (durationS) => patch({ durationS }) : undefined} />
        <RowSlider disabled={!host} title={t('freezeRange')} value={c.freezeRangeM} min={LIMITS.freezeRangeM[0]} max={LIMITS.freezeRangeM[1]} step={5} format={(m) => t('meters', { n: m })} onChange={(freezeRangeM) => patch({ freezeRangeM })} />
        <RowSwitch disabled={!host} title={t('missions')} hint={t('missionsHint')} checked={c.missionsEnabled} onChange={(missionsEnabled) => patch({ missionsEnabled })} />
        <RowSwitch disabled={!host} title={t('powerups')} hint={t('powerupsHint')} checked={c.powerupsEnabled} onChange={(powerupsEnabled) => patch({ powerupsEnabled })} />
        <RowSwitch disabled={!host} title={t('shrinking')} checked={c.shrinkingEnabled} onChange={(shrinkingEnabled) => patch({ shrinkingEnabled })} />
        {c.shrinkingEnabled && <RowSlider disabled={!host} title={t('shrinkEvery')} value={c.shrinkIntervalS / 60} min={1} max={15} step={1} format={(m) => t('minutes', { n: m })} onChange={(m) => patch({ shrinkIntervalS: m * 60 })} />}
        <RowSlider disabled={!host} title={t('maxPlayers')} value={c.maxPlayers} min={Math.max(2, v.players.length)} max={LIMITS.maxPlayers[1]} step={1} format={String} onChange={(maxPlayers) => patch({ maxPlayers })} />
      </Group>

      <GpsCard key={access} access={access} />

      <div className="grid gap-3">
        {!ready && <p className="text-center text-[0.875rem] text-secondary">{t('needTeams')}</p>}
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
          <Button className="w-full" onClick={copy}><Copy size={18} aria-hidden /><span dir="ltr" className="truncate text-[0.875rem]">{link}</span></Button>
        </div>
      </Sheet>
      <LocationPrompt auto link={link} />
      <Confirm open={leaving} onClose={() => setLeaving(false)} title={t('leave')} body={t('leaveConfirm')} action={t('leave')} onConfirm={src.leave} />
      <Confirm open={!!kick} onClose={() => setKick(null)} title={t('kick', { name: kick?.nickname ?? '' })} action={t('kick', { name: kick?.nickname ?? '' })} onConfirm={() => kick && void run({ type: 'kick', userId: kick.id })} />
    </Screen>
  );
}

function Presets({ config, apply }: { config: GameConfig; apply: (p: Partial<GameConfig>) => void }) {
  const { t } = useT();
  const [mine, setMine] = useState<HostPreset[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  useEffect(() => void api<HostPreset[]>('GET', '/api/presets').then(setMine, () => {}), []);
  const chip = (on: boolean) => `min-h-12 rounded-full px-5 font-semibold whitespace-nowrap ${on ? 'bg-primary text-ink' : 'bg-control'}`;
  const save = async () => {
    try {
      const p = await api<HostPreset>('POST', '/api/presets', { name: name.trim(), config });
      setMine((m) => [...m.filter((x) => x.name !== p.name), p]);
      setNaming(false);
      setName('');
      toast(t('presetSaved'), 'good');
    } catch (e) {
      toast(t(errorKey((e as { code: string }).code)), 'bad');
    }
  };
  return (
    <section>
      <h2 className="mb-2 px-4 text-[0.9375rem] font-semibold tracking-normal text-secondary">{t('presets')}</h2>
      <div className="scroll-quiet -mx-4 flex gap-2 overflow-x-auto px-4">
        {(Object.keys(PRESETS) as PresetId[]).map((id) => (
          <button key={id} type="button" aria-pressed={config.presetName === id} onClick={() => apply({ ...PRESETS[id], ...(config.outline ? { radiusM: config.radiusM } : {}), presetName: id })} className={chip(config.presetName === id)}>{t(`preset_${id}`)}</button>
        ))}
        {mine.map((p) => (
          <span key={p.id} className="flex">
            {/* A saved preset brings back the rules and the place. */}
            <button type="button" aria-pressed={config.presetName === p.name} onClick={() => apply({ outline: undefined, ...p.config, presetName: p.name })} className={`${chip(config.presetName === p.name)} rounded-e-none pe-2`}>{p.name}</button>
            <button
              type="button" aria-label={t('presetDelete', { name: p.name })}
              onClick={() => void api('DELETE', `/api/presets?id=${p.id}`).then(() => setMine((m) => m.filter((x) => x.id !== p.id)), () => {})}
              className={`${chip(config.presetName === p.name)} rounded-s-none ps-2 pe-4`}
            >
              <Trash2 size={16} />
            </button>
          </span>
        ))}
        <button type="button" onClick={() => setNaming(true)} className="min-h-12 rounded-full border border-hairline px-5 font-semibold whitespace-nowrap text-hider">{t('presetSave')}</button>
      </div>
      <Sheet open={naming} onClose={() => setNaming(false)} title={t('presetSave')}>
        <form className="grid gap-3 py-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void save(); }}>
          <label htmlFor="preset" className="font-medium">{t('presetName')}</label>
          <input id="preset" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="min-h-13 rounded-2xl border border-hairline bg-control px-4 text-[1.0625rem]" />
          <Button type="submit" look="primary" size="lg" disabled={!name.trim()}>{t('save')}</Button>
        </form>
      </Sheet>
    </section>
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
