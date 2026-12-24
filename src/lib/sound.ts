import type { GameEventType } from '@/engine';
import { useSettings } from '@/store/settings';

let ctx: AudioContext | null = null;

let rest: ReturnType<typeof setTimeout> | undefined;
/** Browsers only allow audio after a tap; Providers calls this on each one. Outside a game the audio hardware goes back off. */
export function unlockAudio() {
  ctx ??= typeof AudioContext !== 'undefined' ? new AudioContext() : null;
  if (ctx?.state === 'suspended') void ctx.resume();
  clearTimeout(rest);
  // Later rather than now, because this tap may be the one that opens a game.
  rest = setTimeout(() => {
    if (!/^\/(play|create|join|demo)/.test(location.pathname)) void ctx?.suspend();
  }, 8000);
}

type Note = [freq: number, at: number, len: number, type?: OscillatorType, vol?: number, to?: number];

function play(notes: Note[]) {
  if (!useSettings.getState().sound || !ctx || ctx.state !== 'running') return;
  for (const [f, at, len, type = 'sine', vol = 0.16, to] of notes) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  }
}

const SOUNDS = {
  tick: [[1150, 0, 0.05, 'square', 0.045]],
  start: [[392, 0, 0.16, 'triangle'], [523, 0.15, 0.16, 'triangle'], [784, 0.3, 0.4, 'triangle']],
  reveal: [[880, 0, 0.7, 'sine', 0.2, 620], [1320, 0.05, 0.5, 'sine', 0.07, 900]],
  alarm: [[740, 0, 0.16, 'square', 0.09], [554, 0.18, 0.16, 'square', 0.09], [740, 0.36, 0.16, 'square', 0.09], [554, 0.54, 0.2, 'square', 0.09]],
  frozen: [[2100, 0, 0.5, 'triangle', 0.11, 700], [1500, 0.08, 0.7, 'sine', 0.09, 480]],
  free: [[523, 0, 0.12, 'triangle'], [784, 0.12, 0.25, 'triangle']],
  chime: [[659, 0, 0.18], [880, 0.12, 0.18], [1175, 0.24, 0.45]],
  pickup: [[988, 0, 0.09, 'triangle'], [1319, 0.08, 0.22, 'triangle']],
  bad: [[330, 0, 0.3, 'sawtooth', 0.08, 180], [247, 0.28, 0.5, 'sawtooth', 0.08, 120]],
  mission: [[587, 0, 0.14], [587, 0.2, 0.14]],
  flare: [[300, 0, 0.6, 'sawtooth', 0.05, 1900]],
  message: [[1047, 0, 0.09, 'sine', 0.09], [1397, 0.08, 0.16, 'sine', 0.08]],
  end: [[523, 0, 0.2, 'triangle'], [659, 0.18, 0.2, 'triangle'], [784, 0.36, 0.2, 'triangle'], [1047, 0.54, 0.7, 'triangle']],
} satisfies Record<string, Note[]>;
export type SoundName = keyof typeof SOUNDS;
export const sfx = (name: SoundName) => play(SOUNDS[name] as Note[]);

export function buzz(pattern: number | number[]) {
  if (useSettings.getState().vibration) navigator.vibrate?.(pattern);
}

const CUES: Partial<Record<GameEventType, [SoundName, (number | number[])?]>> = {
  round_started: ['start', 200],
  hunt_started: ['start', [200, 80, 200]],
  reveal: ['reveal', [80, 60, 80]],
  freeze_warning: ['alarm', [300, 100, 300, 100, 300]],
  frozen: ['frozen', 500],
  freeze_over: ['free', [60, 60, 60]],
  freeze_moved: ['bad', 400],
  freeze_used: ['frozen'],
  ward_blocked: ['chime', 120],
  low_stamina: ['bad', [120, 80, 120]],
  catch: ['chime', [100, 50, 250]],
  mission_started: ['mission', 100],
  mission_completed: ['chime', 120],
  mission_failed: ['bad', [400, 100, 400]],
  pickup: ['pickup', 60],
  flare: ['flare'],
  shrink_warning: ['mission', [150, 100, 150]],
  outside: ['bad', [300, 100, 300]],
  outside_exposed: ['bad', 500],
  zone_entered: ['bad', [500, 100, 500]],
  hider_gone: ['mission', [120, 80, 120]],
  was_gone: ['bad', 200],
  round_ended: ['end', [200, 100, 200, 100, 400]],
};

export function cue(type: GameEventType) {
  const c = CUES[type];
  if (!c) return;
  sfx(c[0]);
  if (c[1]) buzz(c[1]);
}
