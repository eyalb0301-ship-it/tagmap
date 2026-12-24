import { useEffect, useRef } from 'react';
import type { PlayerView } from '@/engine';
import { onWalkReady, useWalk } from '@/store/walk';

/** Written in portions of this size, not on every position. */
const PORTION_M = 25;

/** Copies my distance, which the server already measures, into this phone's running total. No sensor, no request. */
export function useWalkRecorder(v: PlayerView | null) {
  const key = v?.me && v.startedAt ? `${v.id}:${v.round}` : null;
  const m = v?.me?.stats.distanceM ?? 0;
  const ended = v?.status === 'ended';
  const latest = useRef({ key, m });
  const saved = useRef(0);
  // Leaving takes the view away first. What was walked until then still has to be saved.
  if (key) latest.current = { key, m };
  useEffect(() => {
    saved.current = 0;
    if (!key) return;
    const save = () => {
      const l = latest.current;
      if (l.key === key && l.m > 0) onWalkReady(() => useWalk.getState().record(key, l.m));
    };
    const hide = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', hide);
    addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      removeEventListener('pagehide', save);
      save();
    };
  }, [key]);
  useEffect(() => {
    if (!key || m <= 0 || (!ended && m - saved.current < PORTION_M)) return;
    saved.current = m;
    return onWalkReady(() => useWalk.getState().record(key, m));
  }, [key, m, ended]);
}
