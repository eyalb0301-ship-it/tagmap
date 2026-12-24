'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fromDelta, haveOf, sameView, type GameAction, type Held, type PlayerView, type ViewDelta } from '@/engine';
import { api, ApiFailure, getSupabase } from '@/lib/api';
import { useGps } from '@/lib/hooks';
import { compactFix, PositionGate } from '@/lib/positionGate';
import { moveGap, nextSyncIn } from '@/lib/syncPace';
import { useSession } from '@/store/session';
import type { GameSource } from '../game/types';

export type OnlineState = { state: 'loading' } | { state: 'gone'; code: string } | { state: 'ready'; src: GameSource };

/** While waiting, how often to check whether the player started moving. No network involved. */
const GLANCE_MS = 1800;

/** Out in the field the signal comes and goes, and the others should not keep waiting for someone who left. */
async function sayGoodbye(id: string) {
  for (const pause of [1000, 3000, 8000, 20_000, 0]) {
    try {
      return await api('POST', `/api/lobbies/${id}/action`, { action: { type: 'leave' } });
    } catch (e) {
      const { status = 0 } = e as Partial<ApiFailure>;
      // Already out, or the game is gone.
      if ((status >= 400 && status < 500 && status !== 429) || !pause) return;
    }
    await new Promise((r) => setTimeout(r, pause));
  }
}

/** Keeps one lobby in sync: sends my position, receives my filtered view, and refetches early when nudged over Realtime. */
export function useOnline(id: string): OnlineState {
  const router = useRouter();
  const [view, setView] = useState<PlayerView | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const offset = useRef(0);
  const latest = useRef(0);
  const current = useRef<PlayerView | null>(null);
  const live = view?.status === 'head_start' || view?.status === 'active';
  // The sensor runs only during a round. Leaving or finishing switches it off.
  const gps = useGps(!!live && !gone);

  /** The last full picture, so the server only has to send what came after it. */
  const held = useRef<Held | null>(null);
  const realtime = useRef(false);

  const accept = useCallback((v: PlayerView, d: ViewDelta) => {
    // Responses can overtake each other on mobile networks; never step back in time.
    if (v.now < latest.current) return;
    latest.current = v.now;
    held.current = { view: v, key: d.key, sig: d.sig };
    const before = current.current;
    current.current = v;
    offset.current = v.now - Date.now();
    setOffline(false);
    if (!before || !sameView(before, v)) setView(v);
  }, []);
  const fail = useCallback((e: unknown) => {
    const { code, status } = e instanceof ApiFailure ? e : { code: 'server', status: 500 };
    if (status === 401 || status === 404 || code === 'not_member') {
      useSession.getState().set({ lastLobby: null });
      setGone(status === 401 ? 'not_member' : code);
    } else setOffline(true);
  }, []);

  const nudge = useRef<() => void>(() => {});
  useEffect(() => {
    if (gone) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let busy = false;
    let again = false;
    let due = 0;
    let sentAt = 0;
    const gate = new PositionGate();
    const hidden = () => document.visibilityState === 'hidden';
    /** A brisk run, going by the phone's own measurement. */
    const running = () => (gps.fix.current?.speed ?? 0) > 2.2;
    const gap = () => moveGap(current.current, Date.now() + offset.current, running());
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (Date.now() >= due - 20 || (!hidden() && Date.now() - sentAt >= gap() && gate.worth(gps.fix.current, Date.now()))) void loop();
        else wait();
      }, Math.max(0, Math.min(GLANCE_MS, due - Date.now())));
    };
    const loop = async () => {
      clearTimeout(timer);
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      const f = gps.fix.current;
      // While frozen every step counts, so nothing is held back.
      const fix = gate.worth(f, Date.now(), !!current.current?.me?.freeze) ? f : null;
      const base = held.current;
      sentAt = Date.now();
      try {
        const d = await api<ViewDelta>('POST', `/api/lobbies/${id}/sync`, {
          ...(fix ? { position: compactFix(fix) } : {}), ...(base ? { have: haveOf(base) } : {}), ...(hidden() ? { hidden: true } : {}),
        });
        if (fix) gate.sent(fix, Date.now());
        // An action's answer may have arrived in between; then this one was built on something we no longer hold.
        const v = fromDelta(d, held.current === base ? base : null);
        if (v) accept(v, d);
        else {
          held.current = null;
          again = true;
        }
      } catch (e) {
        if (!stop) fail(e);
      }
      busy = false;
      if (stop) return;
      const v = current.current;
      due = Date.now() + (again ? 150 : nextSyncIn(v, Date.now() + offset.current, { live: realtime.current, still: gate.still, running: running(), hidden: hidden() }));
      again = false;
      wait();
    };
    nudge.current = () => void loop();
    void loop();
    // A glance at another app and back is no reason to ask again.
    const wake = () => document.visibilityState === 'visible' && (Date.now() - sentAt > 1500 ? nudge.current() : wait());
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
          realtime.current = s === 'SUBSCRIBED';
          if (s === 'SUBSCRIBED') void ch.track({ at: Date.now() });
          // Until it is back, ask at the old pace. Asking now also picks up anything missed.
          else if (!stopped) nudge.current();
        });
      off = () => {
        realtime.current = false;
        void db.removeChannel(ch);
      };
    });
    return () => {
      stopped = true;
      off();
    };
  }, [id, meId, gone]);

  const act = useCallback(async (a: GameAction) => {
    const base = held.current;
    const d = await api<ViewDelta | { ok: true }>('POST', `/api/lobbies/${id}/action`, {
      action: a, ...(a.type === 'catch' && gps.fix.current ? { position: compactFix(gps.fix.current) } : {}), ...(base ? { have: haveOf(base) } : {}),
    });
    if (!('now' in d)) return;
    const v = fromDelta(d, held.current === base ? base : null);
    if (v) accept(v, d);
    // Another answer came in between, so this one no longer fits. Ask once more.
    else nudge.current();
  }, [id, accept, gps.fix]);
  const leave = useCallback(() => {
    setGone('left');
    useSession.getState().set({ lastLobby: null });
    void sayGoodbye(id);
    router.push('/');
  }, [id, router]);
  const clock = useCallback(() => Date.now() + offset.current, []);
  const { status: gpsStatus, accuracy, watch } = gps;

  return useMemo<OnlineState>(() => {
    if (gone) return { state: 'gone', code: gone };
    if (!view) return { state: 'loading' };
    return {
      state: 'ready',
      src: { view, clock, act, leave, rematch: () => act({ type: 'rematch' }), replayHref: `/replays/view?id=${view.id}&round=${view.round}`, gps: { status: gpsStatus, accuracy }, here: watch, offline },
    };
  }, [gone, view, clock, act, leave, gpsStatus, accuracy, watch, offline]);
}
