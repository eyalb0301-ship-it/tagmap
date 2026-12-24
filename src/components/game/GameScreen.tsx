'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Check, FlaskConical, LocateFixed, Pause, Play, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tuningFor, type GameAction, type LatLng, type PlayerPowerup } from '@/engine';
import { errorKey, useT } from '@/i18n';
import { useClock, useLowBattery, useWakeLock } from '@/lib/hooks';
import type { MapController } from '@/lib/map/controller';
import { buzz, sfx } from '@/lib/sound';
import { openLocationPrompt } from '@/store/location';
import { Button, IconButton } from '../ui/Button';
import { GpsMeter } from '../ui/GpsMeter';
import { LocationPrompt } from '../ui/LocationPrompt';
import { spring } from '../ui/motion';
import { Confirm, Sheet } from '../ui/Sheet';
import { ChatButton } from '../chat/ChatButton';
import { LabSheet } from '../demo/LabSheet';
import { ActionSheet } from './ActionSheet';
import { currentAlert, useEventFeed, type IslandAlert } from './alerts';
import { Details } from './Details';
import { GameMap, MapCredit } from './GameMap';
import { Island } from './Island';
import { PlayersButton, PlayersSheet } from './PlayersSheet';
import { POWERUP_UI } from './powerups';
import { Summary } from './Summary';
import type { GameSource } from './types';

const SPEEDS = [1, 2, 4];

export function GameScreen({ src }: { src: GameSource }) {
  const { t } = useT();
  const { view: v, demo } = src;
  const now = useClock(src.clock, (n) => `${JSON.stringify(currentAlert(v, n, t))}|${v.me?.freeze ? Math.ceil((v.me.freeze.until - n) / 1000) : ''}`);
  const live = v.status === 'head_start' || v.status === 'active';
  useWakeLock(live);
  const passing = useEventFeed(v, t);
  const battery = useLowBattery();
  const [batterySeen, setBatterySeen] = useState(false);
  const warnBattery = live && !demo && battery !== null && !batterySeen;
  useEffect(() => {
    if (!warnBattery) return;
    const id = setTimeout(() => setBatterySeen(true), 7000);
    return () => clearTimeout(id);
  }, [warnBattery]);

  // Without a location there is no game, so the way to unblock it opens by itself.
  const blocked = src.gps?.status === 'denied';
  useEffect(() => {
    if (blocked && live) openLocationPrompt(true);
  }, [blocked, live]);

  const [ctl, setCtl] = useState<MapController | null>(null);
  const [follow, setFollow] = useState(true);
  const [mapOffline, setMapOffline] = useState(false);
  const [error, setError] = useState<IslandAlert | null>(null);
  const [item, setItem] = useState<PlayerPowerup | null>(null);
  const [aiming, setAiming] = useState<PlayerPowerup | null>(null);
  const [catching, setCatching] = useState(false);
  const [ask, setAsk] = useState<'leave' | 'end' | { kick: string; name: string } | null>(null);
  const [lab, setLab] = useState(false);
  const [players, setPlayers] = useState(false);
  const [inset, setInset] = useState(180);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sheet.current) return;
    // Measured once at rest. Pulling the sheet up covers the map rather than shoving it.
    setInset(sheet.current.offsetHeight + 30);
  }, [v.me?.role]);
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 2600);
    return () => clearTimeout(id);
  }, [error]);

  const onMapOffline = useCallback(() => setMapOffline(true), []);

  const run = async (a: GameAction) => {
    try {
      await src.act(a);
      return true;
    } catch (e) {
      const code = (e as { code?: string }).code ?? 'server';
      setError({ key: `x${code}`, tone: 'orange', title: t(errorKey(code)) });
      sfx('bad');
      return false;
    }
  };

  const { flareRangeM } = tuningFor(v.mode);
  const tap = useMemo(() => {
    if (aiming) {
      return (target: LatLng) => void run({ type: 'use_powerup', powerupId: aiming.id, target }).then((ok) => ok && setAiming(null));
    }
    return demo && v.me ? demo.walkTo : undefined;
    // `run` only closes over stable setters and src.act.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiming, demo?.walkTo, !!v.me]);

  if (v.status === 'ended') return <Summary src={src} />;

  /** The simulation waits while the lab is open, so its buttons act on what you were looking at. */
  const openLab = (open: boolean) => {
    setLab(open);
    demo?.setPaused(open);
  };
  const gps = src.gps;
  const gpsAlert: IslandAlert | null =
    src.offline ? { key: 'net', tone: 'orange', title: t('reconnecting') }
    : gps && gps.status !== 'ok' && gps.status !== 'idle' ? { key: 'gps', tone: 'orange', title: t(`gps_${gps.status}`, { n: gps.accuracy }), urgent: gps.status === 'denied' }
    : null;
  const ongoing = currentAlert(v, now, t);
  const batteryAlert: IslandAlert | null = warnBattery ? { key: 'battery', tone: 'orange', title: t('batteryLow', { n: battery }), body: t('batteryLowBody') } : null;
  const aimAlert: IslandAlert | null = aiming && { key: 'aim', tone: 'orange', title: t('aimHint', { n: flareRangeM }), urgent: true };
  const alert = error ?? aimAlert ?? (ongoing?.urgent ? ongoing : null) ?? (gpsAlert?.urgent ? gpsAlert : null) ?? passing ?? (gps?.status === 'lost' ? gpsAlert : null) ?? batteryAlert ?? ongoing ?? gpsAlert;

  const seeker = v.me?.role === 'seeker';
  const isHost = v.me?.isHost && !demo;
  const frozen = v.me?.freeze;

  return (
    <main className="fixed inset-0 h-dvh overflow-hidden overscroll-none select-none">
      <GameMap
        v={v} rangeM={aiming ? flareRangeM : seeker ? v.config.freezeRangeM : null} goal={demo?.goal ?? null} clock={src.clock} bottomInset={inset} here={src.here}
        onTap={tap} onReady={setCtl} onFollowChange={setFollow} onOffline={onMapOffline}
      />
      <AnimatePresence>
        {frozen && (
          <motion.div
            key={frozen.phase} aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}
            className={`pointer-events-none absolute inset-0 flex justify-center pt-[21dvh] ${frozen.phase === 'warning' ? 'shadow-[inset_0_0_3.5rem_.5rem_rgba(255,159,10,.6)]' : 'bg-[#bfefff]/10 shadow-[inset_0_0_4.5rem_1rem_rgba(170,232,255,.6)]'}`}
          >
            <span className="num text-[6rem] leading-none font-bold [text-shadow:0_4px_32px_rgba(0,0,0,.8)]">{Math.max(0, Math.ceil((frozen.until - now) / 1000))}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <h1 className="sr-only">TagMap</h1>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center gap-2 px-safe pt-safe">
        <Island v={v} clock={src.clock} alert={alert} />
        <div className="flex items-center gap-2">
          <PlayersButton n={v.players.length} onOpen={() => setPlayers(true)} />
          {gps && (gps.status === 'ok' || gps.status === 'weak') && <div className="glass rounded-full px-3.5 py-1.5 text-[0.8125rem]"><GpsMeter accuracy={gps.accuracy} /></div>}
        </div>
        {mapOffline && <p className="glass flex items-center gap-2 rounded-full px-4 py-1.5 text-[0.8125rem] text-secondary"><WifiOff size={14} aria-hidden />{t('mapOffline')}</p>}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <MapCredit className="pointer-events-auto -mb-1 w-full max-w-md px-2" />
        <div className="flex w-full max-w-md items-end justify-between">
          <div className="pointer-events-auto flex gap-2">
            {src.chat && <ChatButton {...src.chat} />}
            {demo && (
              <>
                <IconButton label={t(demo.paused ? 'resume' : 'pause')} onClick={() => demo.setPaused(!demo.paused)}>{demo.paused ? <Play size={20} /> : <Pause size={20} />}</IconButton>
                <IconButton label={`${t('speed')} ${demo.speed}×`} onClick={() => demo.setSpeed(SPEEDS[(SPEEDS.indexOf(demo.speed) + 1) % SPEEDS.length])}>
                  <span dir="ltr" className="num text-[0.9375rem] font-bold">{demo.speed}×</span>
                </IconButton>
                <IconButton label={t('lab')} onClick={() => openLab(true)}><FlaskConical size={20} /></IconButton>
              </>
            )}
          </div>
          <div className="pointer-events-auto flex gap-2">
            {aiming && <Button look="glass" size="sm" onClick={() => setAiming(null)}>{t('cancel')}</Button>}
            <IconButton
              label={t('recenter')} look={v.me && follow ? 'active' : 'glass'}
              onClick={() => {
                if (!v.me) return ctl?.fit(v.config, v.boundary.radiusM, 24);
                if (follow) {
                  ctl?.setFollow(false);
                  ctl?.fit(v.config, v.boundary.radiusM, 16);
                } else ctl?.setFollow(true);
              }}
            >
              <LocateFixed size={21} />
            </IconButton>
          </div>
        </div>
        <ActionSheet
          v={v} clock={src.clock} innerRef={sheet}
          onReveal={() => void run({ type: 'reveal' })}
          onFreeze={() => void run({ type: 'freeze' })}
          onCatch={() => setCatching(true)}
          onPowerup={setItem}
          sprint={demo && v.me ? { on: demo.sprint, set: demo.setSprint } : undefined}
          details={
            <Details
              v={v} clock={src.clock} onLeave={() => setAsk('leave')} onEnd={isHost ? () => setAsk('end') : undefined}
            />
          }
        />
      </div>

      <CatchSheet open={catching} onClose={() => setCatching(false)} hiders={v.players.filter((p) => p.role === 'hider' && !p.isCaught)} onCatch={(id) => run({ type: 'catch', targetId: id })} />
      <PowerupSheet
        item={item} live={v.status === 'active'} onClose={() => setItem(null)}
        onUse={(p) => {
          setItem(null);
          if (p.type === 'flare') {
            setAiming(p);
            ctl?.map.easeTo({ zoom: Math.min(ctl.map.getZoom(), 16.6), duration: 400 });
          } else void run({ type: 'use_powerup', powerupId: p.id });
        }}
      />
      <PlayersSheet
        open={players} onClose={() => setPlayers(false)} v={v} onLeave={() => { setPlayers(false); setAsk('leave'); }}
        onKick={isHost ? (kick, name) => { setPlayers(false); setAsk({ kick, name }); } : undefined}
      />
      <Confirm open={ask === 'leave'} onClose={() => setAsk(null)} title={t('leaveAsk')} body={demo ? undefined : t('leaveBody')} action={t('leaveYes')} cancel={t('leaveNo')} onConfirm={src.leave} />
      <Confirm open={ask === 'end'} onClose={() => setAsk(null)} title={t('endRound')} body={t('endConfirm')} action={t('endRound')} onConfirm={() => void run({ type: 'end' })} />
      <Confirm
        open={typeof ask === 'object' && ask !== null} onClose={() => setAsk(null)} title={typeof ask === 'object' && ask ? t('kick', { name: ask.name }) : ''}
        action={typeof ask === 'object' && ask ? t('kick', { name: ask.name }) : ''} onConfirm={() => typeof ask === 'object' && ask && void run({ type: 'kick', userId: ask.kick })}
      />
      {demo && <LabSheet open={lab} onClose={() => openLab(false)} game={demo.game} />}
      {src.gps && <LocationPrompt link={`${location.origin}/j/${v.code}`} />}
    </main>
  );
}

function CatchSheet({ open, onClose, hiders, onCatch }: { open: boolean; onClose: () => void; hiders: { id: string; nickname: string }[]; onCatch: (id: string) => Promise<boolean> }) {
  const { t } = useT();
  const [pick, setPick] = useState<string | null>(null);
  const chosen = hiders.find((h) => h.id === pick);
  const close = () => {
    setPick(null);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={t('catchTitle')} note={t('catchBody')}>
      <ul className="grid gap-2 py-3">
        {hiders.map((h) => (
          <li key={h.id}>
            <motion.button
              type="button" whileTap={{ scale: 0.97 }} transition={spring} aria-pressed={pick === h.id}
              onClick={() => { buzz(10); setPick(h.id); }}
              className={`flex min-h-14 w-full items-center justify-between rounded-2xl px-5 text-start text-[1.0625rem] font-semibold ${pick === h.id ? 'bg-seeker text-ink' : 'bg-control'}`}
            >
              {h.nickname || t('you')}{pick === h.id && <Check size={22} aria-hidden />}
            </motion.button>
          </li>
        ))}
      </ul>
      <Button look="seeker" size="lg" className="w-full" disabled={!chosen} onClick={async () => { await onCatch(chosen!.id); close(); }}>
        {chosen ? t('catchConfirm', { name: chosen.nickname }) : t('catch')}
      </Button>
    </Sheet>
  );
}

function PowerupSheet({ item, live, onClose, onUse }: { item: PlayerPowerup | null; live: boolean; onClose: () => void; onUse: (p: PlayerPowerup) => void }) {
  const { t } = useT();
  // Keep the last item while the sheet slides away.
  const last = useRef(item);
  if (item) last.current = item;
  const ui = last.current && POWERUP_UI[last.current.type];
  return (
    <Sheet open={!!item} onClose={onClose} title={ui ? t(ui.name) : ''}>
      {ui && (
        <>
          <div className="flex items-center gap-4 py-3">
            <span className="grid size-16 shrink-0 place-items-center rounded-[1.25rem] bg-powerup/22 text-[#dba6ff]"><ui.icon size={30} aria-hidden /></span>
            <p className="text-[1.0625rem]">{t(ui.text)}</p>
          </div>
          <Button look="primary" size="lg" className="mt-2 w-full" disabled={!live} onClick={() => item && onUse(item)}>{t(last.current?.type === 'flare' ? 'aim' : 'use')}</Button>
        </>
      )}
    </Sheet>
  );
}
