import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GpsFilter, type PositionFix } from '@/engine';

export type GpsStatus = 'idle' | 'waiting' | 'ok' | 'weak' | 'denied' | 'unavailable' | 'insecure';

/** Live location, smoothed. Runs only while `enabled`, and stops the sensor the moment it is not. */
export function useGps(enabled: boolean) {
  const fix = useRef<PositionFix | null>(null);
  const [status, setStatus] = useState<GpsStatus>('idle');
  const [accuracy, setAccuracy] = useState(0);
  useEffect(() => {
    fix.current = null;
    if (!enabled) return setStatus('idle');
    if (!window.isSecureContext) return setStatus('insecure');
    if (!navigator.geolocation) return setStatus('unavailable');
    setStatus('waiting');
    const filter = new GpsFilter();
    const id = navigator.geolocation.watchPosition(
      ({ coords: c }) => {
        // Arrival time, not device time: phone clocks and cached fixes disagree.
        const raw = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, speed: c.speed !== null && c.speed >= 0 ? c.speed : null, at: Date.now() };
        fix.current = filter.push(raw);
        setAccuracy(Math.round(c.accuracy));
        setStatus(c.accuracy > 35 ? 'weak' : 'ok');
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) setStatus('denied');
        else if (!fix.current) setStatus('unavailable');
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);
  return { fix, status, accuracy };
}

export function locateOnce(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unavailable'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }), reject,
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 10_000 },
    );
  });
}

/** Keeps the screen on. The lock is dropped whenever the page is hidden, so it is taken again on return. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = async () => {
      if (document.visibilityState !== 'visible') return;
      const l = await navigator.wakeLock.request('screen').catch(() => null);
      if (gone) void l?.release();
      else lock = l;
    };
    void take();
    document.addEventListener('visibilitychange', take);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [enabled]);
}

/** Re-renders on an interval with the game's own clock (simulated in the demo, server-aligned online). */
export function useClock(read: () => number, everyMs = 200) {
  const [now, setNow] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setNow(read()), everyMs);
    return () => clearInterval(id);
  }, [read, everyMs]);
  return now;
}

const noop = () => () => {};
/** True only for a mouse-and-keyboard device. False on the server. */
export const useFinePointer = () => useSyncExternalStore(noop, () => matchMedia('(hover: hover) and (pointer: fine)').matches, () => false);
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);
