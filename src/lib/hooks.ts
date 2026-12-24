import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { GpsFilter, type PositionFix } from '@/engine';
import { useLocationAccess } from '@/store/location';

export type GpsStatus = 'idle' | 'waiting' | 'ok' | 'weak' | 'lost' | 'denied' | 'unavailable' | 'insecure';

export type GpsLevel = 'weak' | 'good' | 'great';
export const gpsLevel = (accuracy: number): GpsLevel => (accuracy > 35 ? 'weak' : accuracy > 12 ? 'good' : 'great');

/** Runs `start` whenever the page is showing and its cleanup whenever it is not. */
function whileVisible(start: () => () => void): () => void {
  let end: (() => void) | null = null;
  const on = () => {
    if (document.visibilityState === 'visible') end ??= start();
    else {
      end?.();
      end = null;
    }
  };
  on();
  document.addEventListener('visibilitychange', on);
  return () => {
    document.removeEventListener('visibilitychange', on);
    end?.();
    end = null;
  };
}

/** No update for this long is worth checking. */
const QUIET_MS = 25_000;

/** Live location, smoothed. The sensor runs only while `enabled` and the page is showing. */
export function useGps(enabled: boolean) {
  const fix = useRef<PositionFix | null>(null);
  const [status, setStatus] = useState<GpsStatus>('idle');
  const [accuracy, setAccuracy] = useState(0);
  const watchers = useRef(new Set<(f: PositionFix) => void>());
  /** Hears every new fix without drawing anything again. */
  const watch = useCallback((fn: (f: PositionFix) => void) => {
    watchers.current.add(fn);
    if (fix.current) fn(fix.current);
    return () => void watchers.current.delete(fn);
  }, []);
  // Location allowed after a refusal: start over, or the refused sensor would stay silent.
  const allowed = useLocationAccess((s) => s.access === 'granted');
  useEffect(() => {
    fix.current = null;
    if (!enabled) return setStatus('idle');
    if (!window.isSecureContext) return setStatus('insecure');
    if (!navigator.geolocation) return setStatus('unavailable');
    setStatus('waiting');
    const filter = new GpsFilter();
    let last = Date.now();
    let checking = false;
    let gone = false;
    const got = ({ coords: c }: GeolocationPosition) => {
      last = Date.now();
      // Arrival time, not device time: phone clocks and cached fixes disagree.
      const raw = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, speed: c.speed !== null && c.speed >= 0 ? c.speed : null, at: Date.now() };
      const before = fix.current;
      fix.current = filter.push(raw);
      if (fix.current !== before) watchers.current.forEach((fn) => fn(fix.current!));
      // A metre more or less every second is not worth drawing the screen again.
      const n = Math.round(c.accuracy);
      setAccuracy((old) => (gpsLevel(old) !== gpsLevel(n) || Math.abs(old - n) > 2 ? n : old));
      setStatus(gpsLevel(c.accuracy) === 'weak' ? 'weak' : 'ok');
    };
    // A phone lying still may simply have nothing to report, so ask before calling the signal lost.
    const check = () => {
      if (checking) return;
      checking = true;
      navigator.geolocation.getCurrentPosition(
        (p) => { checking = false; if (!gone) got(p); },
        (e) => { checking = false; if (!gone && fix.current && Date.now() - last > QUIET_MS) setStatus(e.code === e.PERMISSION_DENIED ? 'denied' : 'lost'); },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 },
      );
    };
    const stop = whileVisible(() => {
      last = Date.now();
      const timer = setInterval(() => fix.current && Date.now() - last > QUIET_MS && check(), 5000);
      const id = navigator.geolocation.watchPosition(
        got,
        (e) => {
          if (e.code === e.PERMISSION_DENIED) setStatus('denied');
          else if (!fix.current) setStatus('unavailable');
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 20_000 },
      );
      return () => {
        clearInterval(timer);
        navigator.geolocation.clearWatch(id);
      };
    });
    return () => {
      gone = true;
      stop();
    };
  }, [enabled, allowed]);
  return { fix, status, accuracy, watch };
}

/** Longest a readiness check may keep the sensor on. */
const CHECK_MS = 45_000;

/** A reading for the lobby: runs until the signal is excellent or time is up, then switches the sensor off and keeps the answer. */
export function useGpsCheck(enabled: boolean) {
  const [done, setDone] = useState(false);
  const { status, accuracy } = useGps(enabled && !done);
  const kept = useRef<{ status: GpsStatus; accuracy: number }>({ status: 'idle', accuracy: 0 });
  // A repeated check keeps showing the last answer until it has a new one.
  if (status !== 'idle' && (status !== 'waiting' || kept.current.status === 'idle')) kept.current = { status, accuracy };
  const great = status === 'ok' && gpsLevel(accuracy) === 'great';
  useEffect(() => {
    if (!enabled || done) return;
    const id = setTimeout(() => setDone(true), great ? 0 : CHECK_MS);
    return () => clearTimeout(id);
  }, [enabled, done, great]);
  // Coming back to the page is a fresh look: the player may have gone outside.
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && setDone(false);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return enabled ? kept.current : { status, accuracy };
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

/** Keeps the screen on during a round, and lets go of it at once when the page is hidden. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    return whileVisible(() => {
      let lock: WakeLockSentinel | null = null;
      let gone = false;
      void navigator.wakeLock.request('screen').then((l) => {
        if (gone) void l.release();
        else lock = l;
      }, () => {});
      return () => {
        gone = true;
        void lock?.release();
      };
    });
  }, [enabled]);
}

interface Battery extends EventTarget {
  level: number;
  charging: boolean;
}
/** Percent left once it is low and not charging, else null. iPhones do not tell websites, so there it stays null. */
export function useLowBattery(): number | null {
  const [low, setLow] = useState<number | null>(null);
  useEffect(() => {
    let b: Battery | undefined;
    let gone = false;
    const read = () => b && setLow(b.level <= 0.2 && !b.charging ? Math.round(b.level * 100) : null);
    void (navigator as Navigator & { getBattery?: () => Promise<Battery> }).getBattery?.().then((x) => {
      if (gone) return;
      b = x;
      read();
      for (const e of ['levelchange', 'chargingchange']) b.addEventListener(e, read);
    }).catch(() => {});
    return () => {
      gone = true;
      for (const e of ['levelchange', 'chargingchange']) b?.removeEventListener(e, read);
    };
  }, []);
  return low;
}

const beats = new Set<() => void>();
let stopBeat: (() => void) | null = null;
/** One timer for every clock on the screen, so the phone wakes up once and not once per clock. Rests while the page is hidden. */
function onBeat(fn: () => void): () => void {
  beats.add(fn);
  fn();
  stopBeat ??= whileVisible(() => {
    const all = () => beats.forEach((f) => f());
    all();
    const id = setInterval(all, 250);
    return () => clearInterval(id);
  });
  return () => {
    beats.delete(fn);
    if (beats.size) return;
    stopBeat?.();
    stopBeat = null;
  };
}

/**
 * The game's own clock (simulated in the demo, server-aligned online). It looks four times a second, but draws again only
 * when `shows`, a summary of what this component displays, has changed. Stops while the page is hidden.
 */
export function useClock(read: () => number, shows: (now: number) => unknown) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const now = read();
  const drawn = useRef<unknown>(null);
  const look = useRef(shows);
  drawn.current = shows(now);
  look.current = shows;
  useEffect(() => onBeat(() => look.current(read()) !== drawn.current && redraw()), [read]);
  return now;
}

const noop = () => () => {};
/** True only for a mouse-and-keyboard device. False on the server. */
export const useFinePointer = () => useSyncExternalStore(noop, () => matchMedia('(hover: hover) and (pointer: fine)').matches, () => false);
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);
