'use client';

import { create } from 'zustand';
import { device } from '@/lib/platform';

export type Access = 'unknown' | 'granted' | 'denied';
/** Why a request ended without a location, other than a refusal. `silent`: the browser never answered. */
export type Problem = 'dismissed' | 'signal' | 'timeout' | 'silent';

interface State {
  access: Access;
  open: boolean;
  dismissed: boolean;
  busy: boolean;
  problem: Problem | null;
  /** The browser allows the site, but the device blocks the browser. */
  system: boolean;
  /** Times the player tried again and was still blocked. */
  tries: number;
}

/** For this page load only: the browser, not us, remembers the permission. */
export const useLocationAccess = create<State>(() => ({ access: 'unknown', open: false, dismissed: false, busy: false, problem: null, system: false, tries: 0 }));
const set = useLocationAccess.setState;
const get = useLocationAccess.getState;

/** `blocked`: the sensor itself was just refused, which is surer than what the browser reports. */
export const openLocationPrompt = (blocked = false) => {
  set({ open: true, ...(blocked ? { access: 'denied' as const, problem: null } : {}) });
  void refreshAccess('look');
};
export const closeLocationPrompt = () => set({ open: false, dismissed: true });

export const canAsk = () => window.isSecureContext && !!navigator.geolocation;
/** Older browsers cannot say, which gives undefined. */
export const permission = async () => navigator.permissions?.query({ name: 'geolocation' }).catch(() => undefined);

const FIX_MS = 10_000;
/** The wait above starts only after the player answers, and some in-app browsers never answer at all. */
const SILENT_MS = 12_000;
let turn = 0;

/** Must run straight from the tap: nothing may be awaited before the browser is asked, or iPhones show no question. */
export function askLocation(tapped = true): void {
  const mine = ++turn;
  let silent: ReturnType<typeof setTimeout> | undefined;
  const settle = (s: Partial<State>) => {
    clearTimeout(silent);
    // A late answer to an older question still counts when it is a yes.
    if (mine === turn || s.access === 'granted') set({ busy: false, problem: null, system: false, ...s });
  };
  if (!navigator.geolocation) return settle({ problem: 'silent' });
  navigator.geolocation.getCurrentPosition(
    () => settle({ access: 'granted', open: false, tries: 0 }),
    async (e) => {
      // Allowed, but nothing found yet.
      if (e.code === e.POSITION_UNAVAILABLE) return settle({ access: 'granted', problem: 'signal' });
      if (e.code === e.TIMEOUT) return settle({ access: 'granted', problem: 'timeout' });
      const state = (await permission())?.state;
      // Closing the question is not blocking: the browser will show it again.
      if (state === 'prompt' && !device().webkit) return settle({ access: 'unknown', problem: 'dismissed' });
      settle({ access: 'denied', system: state === 'granted', tries: get().tries + (tapped && get().access === 'denied' ? 1 : 0) });
    },
    { timeout: FIX_MS, maximumAge: 60_000 },
  );
  set({ busy: true });
  silent = setTimeout(() => mine === turn && set({ busy: false, problem: 'silent' }), SILENT_MS);
}

/**
 * Catches a change made in the settings. Runs once per event, never on a timer.
 * `return`: the player came back to the page, so it is worth trying the sensor where the browser's word is not enough.
 */
export async function refreshAccess(why: 'look' | 'return'): Promise<void> {
  const settled = () => get().busy || (get().access === 'granted' && !get().problem);
  const state = (await permission())?.state;
  if (state === 'denied' && !get().busy) set({ access: 'denied', problem: null });
  if (settled()) return;
  const { access, problem, system } = get();
  if (state === 'granted' && !system && !problem) return set({ access: 'granted', open: false, tries: 0 });
  if (state === 'prompt' && !device().webkit) return access === 'denied' ? set({ access: 'unknown', tries: 0 }) : undefined;
  if (why === 'return' && (access === 'denied' || (problem && problem !== 'silent' && problem !== 'dismissed'))) askLocation(false);
}

/**
 * Explains, then asks, at the moment location is needed. Settles once the player allowed it or closed the sheet:
 * closing is a valid answer, and the lobby still offers the button. Needs a mounted <LocationPrompt />.
 */
export async function ensureLocation(): Promise<void> {
  if (!canAsk() && !device().inApp) return;
  await refreshAccess('look');
  if (get().access === 'granted' && !get().problem) return;
  set({ open: true });
  await new Promise<void>((done) => {
    const off = useLocationAccess.subscribe((s) => {
      if (s.open) return;
      off();
      done();
    });
  });
}
