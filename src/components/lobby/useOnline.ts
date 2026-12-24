'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameAction, PlayerView, PositionFix } from '@/engine';
import { api, ApiFailure, getSupabase } from '@/lib/api';
import { useGps } from '@/lib/hooks';
import { useSession } from '@/store/session';
import type { GameSource } from '../game/types';

export type OnlineState = { state: 'loading' } | { state: 'gone'; code: string } | { state: 'ready'; src: GameSource };

const EVERY = { setup: 2000, head_start: 1800, active: 1800, ended: 4000 };

/** Keeps one lobby in sync: sends my position, receives my filtered view, and refetches early when nudged over Realtime. */
export function useOnline(id: string): OnlineState {
  const router = useRouter();
  const [view, setView] = useState<PlayerView | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const offset = useRef(0);
  const latest = useRef(0);
  const live = view?.status === 'head_start' || view?.status === 'active';
  // The sensor runs only during a round. Leaving or finishing switches it off.
  const gps = useGps(!!live && !gone);

  const accept = useCallback((v: PlayerView) => {
    // Responses can overtake each other on mobile networks; never step back in time.
    if (v.now < latest.current) return;
    latest.current = v.now;
    offset.current = v.now - Date.now();
    setOffline(false);
    setView(v);
  }, []);
  const fail = useCallback((e: unknown) => {
    const { code, status } = e instanceof ApiFailure ? e : { code: 'server', status: 500 };
    if (status === 401 || status === 404 || code === 'not_member') {
      useSession.getState().set({ lastLobby: null });
      setGone(status === 401 ? 'not_member' : code);
    } else setOffline(true);
  }, []);

  const status = useRef<keyof typeof EVERY>('setup');
  status.current = view?.status ?? 'setup';
  const nudge = useRef<() => void>(() => {});
  useEffect(() => {
    if (gone) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let busy = false;
    let again = false;
    let sent: PositionFix | null = null;
    const loop = async () => {
      clearTimeout(timer);
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      // Only a new fix is worth sending; an old one would freeze a moving player in place.
      const fix = gps.fix.current !== sent ? gps.fix.current : null;
      try {
        accept(await api<PlayerView>('POST', `/api/lobbies/${id}/sync`, { position: fix }));
        sent = fix ?? sent;
      } catch (e) {
        if (!stop) fail(e);
      }
      busy = false;
      if (stop) return;
      timer = setTimeout(loop, again ? 150 : EVERY[status.current]);
      again = false;
    };
    nudge.current = () => void loop();
    void loop();
    const wake = () => document.visibilityState === 'visible' && nudge.current();
    document.addEventListener('visibilitychange', wake);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [id, gone, accept, fail, gps.fix]);

  const meId = view?.me?.id;
  useEffect(() => {
    if (!meId || gone) return;
    let off = () => {};
    let stopped = false;
    void getSupabase().then((db) => {
      if (!db || stopped) return;
      const ch = db.channel(`lobby:${id}`, { config: { private: true, presence: { key: meId } } });
      ch.on('broadcast', { event: 'changed' }, () => nudge.current())
        .on('presence', { event: 'join' }, () => nudge.current())
        .subscribe((s) => {
          if (s === 'SUBSCRIBED') void ch.track({ at: Date.now() });
        });
      off = () => void db.removeChannel(ch);
    });
    return () => {
      stopped = true;
      off();
    };
  }, [id, meId, gone]);

  const act = useCallback(async (a: GameAction) => {
    const v = await api<PlayerView | null>('POST', `/api/lobbies/${id}/action`, a);
    if (v && 'now' in v) accept(v);
  }, [id, accept]);
  const leave = useCallback(() => {
    setGone('left');
    useSession.getState().set({ lastLobby: null });
    void act({ type: 'leave' }).catch(() => {});
    router.push('/');
  }, [act, router]);
  const clock = useCallback(() => Date.now() + offset.current, []);
  const { status: gpsStatus, accuracy } = gps;

  return useMemo<OnlineState>(() => {
    if (gone) return { state: 'gone', code: gone };
    if (!view) return { state: 'loading' };
    return {
      state: 'ready',
      src: { view, clock, act, leave, rematch: () => act({ type: 'rematch' }), replayHref: `/replays/view?id=${view.id}&round=${view.round}`, gps: { status: gpsStatus, accuracy }, offline },
    };
  }, [gone, view, clock, act, leave, gpsStatus, accuracy, offline]);
}
