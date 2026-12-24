import { useEffect, useRef, useState } from 'react';
import type { GameEvent, PlayerView } from '@/engine';
import { clock, type Key, type T } from '@/i18n';
import { useClock } from '@/lib/hooks';
import { cue, sfx } from '@/lib/sound';
import { POWERUP_UI } from './powerups';

export type AlertTone = 'neutral' | 'red' | 'cyan' | 'amber' | 'orange' | 'green' | 'purple';
export interface IslandAlert {
  key: string;
  tone: AlertTone;
  title: string;
  body?: string;
  /** Beats a passing notification. */
  urgent?: boolean;
}

/** Ongoing situations, most pressing first. */
export function currentAlert(v: PlayerView, now: number, t: T): IslandAlert | null {
  const me = v.me;
  const secs = (until: number) => Math.max(0, Math.ceil((until - now) / 1000));
  if (v.status === 'head_start') {
    return me?.role === 'seeker'
      ? { key: 'head', tone: 'red', title: t('huntIn'), body: t('seekersWait') }
      : { key: 'head', tone: 'cyan', title: t('hideNow'), body: t('seekersWait') };
  }
  if (me?.freeze?.phase === 'warning') return { key: 'warn', tone: 'orange', title: t('freezeWarnTitle'), body: t('freezeWarnBody'), urgent: true };
  if (me?.freeze) {
    return { key: 'frozen', tone: 'cyan', title: t('frozenTitle'), body: me.freeze.moved ? t('frozenMoved') : t('frozenBody', { n: secs(me.freeze.until) }), urgent: true };
  }
  if (me && me.zoneLabel !== null) {
    return { key: 'zone', tone: 'red', title: me.zoneLabel ? t('zoneBanner', { name: me.zoneLabel }) : t('zoneBannerPlain'), urgent: true };
  }
  if (me?.outsideSince) return { key: 'outside', tone: 'red', title: t('outsideBanner'), body: me.exposed ? t('exposedBanner') : undefined, urgent: true };
  if (me?.exposed) return { key: 'exposed', tone: 'red', title: t('exposedBanner'), body: v.penaltyUntil > now ? clock(v.penaltyUntil - now) : undefined };
  if (me?.role === 'hider' && me.isRunning && me.stamina < 30) return { key: 'stamina', tone: 'orange', title: t('staminaBanner') };
  if (v.penaltyUntil > now) return { key: 'penalty', tone: 'red', title: t('penaltySeeker', { t: clock(v.penaltyUntil - now) }) };
  if (v.mission?.status === 'holding') {
    return { key: 'hold', tone: 'amber', title: t(me?.role === 'hider' ? 'missionHolding' : 'missionHoldingSeeker'), body: clock(v.mission.startedHoldingAt! + v.mission.holdS * 1000 - now) };
  }
  return null;
}

type ViewEvent = Omit<GameEvent, 'audience'>;

function describe(e: ViewEvent, v: PlayerView, t: T): Omit<IslandAlert, 'key'> | null {
  const me = v.me;
  const seeker = me?.role === 'seeker';
  const { name = '', target = '', count = 0, powerup } = e.data;
  const item = powerup ? t(POWERUP_UI[powerup].name) : '';
  switch (e.type) {
    case 'hunt_started': return { tone: 'red', title: t('ev_hunt_started') };
    case 'catch': return e.data.targetId === me?.id ? { tone: 'red', title: t('ev_caught_me') } : { tone: 'red', title: t('ev_catch', { name, target }) };
    case 'reveal': return me && !seeker ? { tone: 'red', title: t('ev_reveal_hider') } : { tone: 'red', title: t('ev_reveal_seeker', { n: count }) };
    case 'freeze_used': return { tone: 'neutral', title: count ? t('ev_freeze_used', { n: count }) : t('ev_freeze_none') };
    case 'freeze_over': return { tone: 'green', title: t('ev_freeze_over') };
    case 'freeze_moved': return { tone: 'red', title: t('ev_freeze_moved') };
    case 'ward_blocked': return { tone: 'green', title: t('ev_ward_blocked') };
    case 'mission_started': return { tone: 'amber', title: t('ev_mission_started'), body: seeker ? undefined : t('missionPending') };
    case 'mission_completed': return { tone: 'green', title: name ? t('ev_mission_completed', { name }) : t('ev_mission_done') };
    case 'mission_failed': return { tone: 'red', title: t('ev_mission_failed') };
    case 'penalty_over': return { tone: 'neutral', title: t('ev_penalty_over') };
    case 'pickup': return { tone: 'green', title: t('ev_pickup', { item }) };
    case 'powerup_used': return { tone: 'purple', title: t('ev_powerup_used', { item }) };
    case 'flare': return { tone: 'orange', title: t('ev_flare'), body: seeker ? undefined : t('ev_flare_hider') };
    case 'shrink_warning': return { tone: 'cyan', title: t('ev_shrink_warning') };
    case 'outside_exposed': return { tone: 'red', title: t('ev_outside_exposed') };
    case 'hider_gone': return { tone: 'orange', title: t('ev_hider_gone', { name }), body: t('ev_hider_gone_b') };
    case 'hider_back': return { tone: 'neutral', title: t('ev_hider_back', { name }) };
    case 'was_gone': return { tone: 'orange', title: t('ev_was_gone'), body: t('ev_was_gone_b') };
    case 'player_left': return { tone: 'neutral', title: t('ev_player_left', { name }) };
    default: return null; // shown as an ongoing alert, or only heard
  }
}

/** Turns new events into sound, haptics and a passing notification. */
export function useEventFeed(v: PlayerView, t: T): IslandAlert | null {
  const seen = useRef<number | null>(null);
  const [alert, setAlert] = useState<IslandAlert | null>(null);
  useEffect(() => {
    // Opening the page mid-round must not replay its whole history.
    seen.current ??= Math.max(0, ...v.events.filter((e) => e.at < v.now - 2500).map((e) => e.id));
    const fresh = v.events.filter((e) => e.id > seen.current!);
    if (!fresh.length) return;
    seen.current = fresh[fresh.length - 1].id;
    for (const e of fresh) {
      cue(e.type);
      const d = describe(e, v, t);
      if (d) setAlert({ key: `e${e.id}`, ...d });
    }
  }, [v, t]);
  useEffect(() => {
    if (!alert) return;
    const id = setTimeout(() => setAlert(null), 3200);
    return () => clearTimeout(id);
  }, [alert]);
  return alert;
}

/** A tick on each of the last ten seconds, and through a freeze warning. */
export function useCountdownTicks(v: PlayerView, read: () => number) {
  const until = v.me?.freeze?.phase === 'warning' ? v.me.freeze.until : v.status === 'head_start' ? v.huntStartsAt : v.status === 'active' ? v.endsAt : null;
  const left = (now: number) => (until ? Math.ceil((until - now) / 1000) : -1);
  // Only the last seconds make a sound, so only they need another look.
  const s = left(useClock(read, (n) => Math.min(11, left(n))));
  useEffect(() => {
    if (s > 0 && s <= 10) sfx('tick');
  }, [s]);
}

export function phase(v: PlayerView): { key: Key; tone: AlertTone } {
  if (v.status === 'head_start') return { key: 'phase_head_start', tone: 'neutral' };
  if (v.me?.freeze) return { key: 'phase_frozen', tone: 'orange' };
  if (v.mission) return { key: 'phase_mission', tone: 'amber' };
  return { key: 'phase_hunt', tone: 'red' };
}
