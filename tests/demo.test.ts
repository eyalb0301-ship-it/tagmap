import { expect, test } from 'vitest';
import { boundaryRing, DEFAULT_CENTER, GANEI_TAL, haversine, pastBoundary } from '@/engine';
import { DEFAULT_DEMO, DEMO_SIZE, DemoGame, type DemoOptions } from '@/sim/DemoGame';
import { seeded } from './rng';

const circle = { ...DEMO_SIZE.circle, center: { ...DEFAULT_CENTER } };

const play = (seed: number, role: 'spectator' | 'hider' | 'seeker' = 'spectator', opts: Partial<DemoOptions> = circle) => {
  const g = new DemoGame({ ...DEFAULT_DEMO, ...opts, role, nickname: 'Me' }, seeded(seed), 1e12);
  while (g.state.status !== 'ended') g.advance(1000);
  return g;
};

test('bot rounds finish, stay balanced and exercise every mechanic', () => {
  const N = 40;
  let hiderWins = 0;
  const seen = new Set<string>();
  for (let i = 1; i <= N; i++) {
    const g = play(i);
    if (g.state.winner === 'hider') hiderWins++;
    g.state.events.forEach((e) => seen.add(e.type));
    expect(g.replay.length).toBeGreaterThan(50);
  }
  expect(hiderWins / N).toBeGreaterThan(0.2);
  expect(hiderWins / N).toBeLessThan(0.8);
  for (const e of ['reveal', 'freeze_warning', 'frozen', 'freeze_over', 'ward_blocked', 'low_stamina', 'mission_completed',
    'mission_failed', 'penalty_over', 'pickup', 'powerup_used', 'flare', 'catch', 'shrink_warning', 'round_ended']) {
    expect(seen, e).toContain(e);
  }
});

test('a round across the whole village is balanced and stays inside its real edge', () => {
  const N = 20;
  let hiderWins = 0;
  for (let i = 1; i <= N; i++) {
    const g = play(i, 'spectator', {});
    if (g.state.winner === 'hider') hiderWins++;
    const area = g.state.config;
    for (const m of g.state.missions) expect(pastBoundary(area, area.radiusM, m.center)).toBeLessThan(0);
    const out = g.replay.filter((s) => s.event === null && pastBoundary(area, area.radiusM, s) > 5);
    expect(out.length / g.replay.length).toBeLessThan(0.01);
  }
  expect(hiderWins / N).toBeGreaterThan(0.2);
  expect(hiderWins / N).toBeLessThan(0.8);
});

test('a shrinking village keeps its shape and never leaves the original line', () => {
  const area = { center: DEFAULT_CENTER, ...GANEI_TAL };
  expect(Math.max(...GANEI_TAL.outline.map((p) => haversine(DEFAULT_CENTER, p)))).toBeLessThanOrEqual(area.radiusM);
  // A field outside the south-west dent is within the radius but not in the village.
  expect(pastBoundary(area, area.radiusM, { lat: 31.7855, lng: 34.7905 })).toBeGreaterThan(50);
  for (const f of [0.95, 0.8, 0.6, 0.4]) {
    for (const [lng, lat] of boundaryRing(area, area.radiusM * f)) expect(pastBoundary(area, area.radiusM, { lat, lng })).toBeLessThan(0.5);
    expect(pastBoundary(area, area.radiusM * f, DEFAULT_CENTER)).toBeLessThan(-30);
  }
});

test('an idle human can play either side, and rematch starts clean', () => {
  const g = play(7, 'seeker');
  expect(g.view().summary).toHaveLength(6);
  g.rematch();
  expect(g.state.status).toBe('head_start');
  expect(g.state.round).toBe(2);
  expect(g.state.players.every((p) => !p.isCaught && p.role === p.initialRole)).toBe(true);
  expect(g.replay.length).toBeLessThan(5);
});

test('frame rate does not change the outcome', () => {
  const run = (step: number) => {
    const g = new DemoGame({ ...DEFAULT_DEMO, ...circle, role: 'spectator' }, seeded(5), 1e12);
    for (let t = 0; t < 60_000; t += step) g.advance(step);
    return Object.values(g.state.locations).map((l) => [l.lat, l.lng]);
  };
  expect(run(50)).toEqual(run(1000));
});

test('test lab buttons do what they say', () => {
  const g = new DemoGame({ ...DEFAULT_DEMO, ...circle, role: 'hider', nickname: 'Me' }, seeded(3), 1e12);
  g.lab.skipHeadStart();
  g.advance(300);
  expect(g.state.status).toBe('active');
  g.lab.freezeMe();
  expect(g.view().me!.freeze?.phase).toBe('warning');
  g.lab.failMission();
  expect(g.state.penaltyUntil).toBeGreaterThan(g.now);
  g.lab.give('ward');
  const ward = g.view().powerups.find((p) => p.type === 'ward')!;
  g.act({ type: 'use_powerup', powerupId: ward.id });
  expect(g.view().me!.wardActive).toBe(true);
});
