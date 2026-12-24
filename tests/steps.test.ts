import { beforeEach, expect, test } from 'vitest';
import { act, addPlayer, createGame, defaultConfig, destination, getPlayer, reportPosition, viewFor, type GameState } from '@/engine';
import { EARTH_M, earthPercent, JOURNEY, km2, lapsOf, nextGoal, nextWalk, rankSteps, stepsOf } from '@/lib/steps';
import { useWalk, walkedToday } from '@/store/walk';
import { seeded } from './rng';

const C = { lat: 32.1, lng: 34.8 };
let s: GameState;
let now: number;
let rng: () => number;
const ctx = () => ({ now, rng });
beforeEach(() => {
  now = 1_800_000_000_000;
  rng = seeded(7);
  s = createGame({ code: 'ABCDEF', host: { id: 'a', nickname: 'A' }, config: defaultConfig(C) }, ctx());
  addPlayer(s, { id: 'b', nickname: 'B', role: 'seeker' }, ctx());
  act(s, 'a', { type: 'start' }, ctx());
});
const walked = () => getPlayer(s, 'a')!.stats.distanceM;
/** `seconds` of fixes every 1.8 s, `noise` metres off in a random direction. */
function go(seconds: number, mps: number, noise: number, o: { accuracy: number; speed: boolean }) {
  const start = s.locations.a ?? C;
  for (let t = 0; t <= seconds; t += 1.8) {
    now += 1800;
    const p = destination(destination(start, 90, t * mps), rng() * 360, rng() * noise);
    reportPosition(s, 'a', { ...p, accuracy: o.accuracy, speed: o.speed ? mps : null, at: now }, ctx());
  }
}

test('ten minutes of standing still add no steps, whether or not the phone reports speed', () => {
  go(600, 0, 2.5, { accuracy: 6, speed: false });
  go(600, 0, 3.5, { accuracy: 10, speed: true });
  go(600, 0, 7, { accuracy: 20, speed: false });
  expect(stepsOf(walked())).toBeLessThan(40);
});

test('a real walk is measured within a tenth', () => {
  go(600, 1.4, 1, { accuracy: 6, speed: true });
  expect(walked() / 840).toBeGreaterThan(0.92);
  expect(walked() / 840).toBeLessThan(1.1);
  const before = walked();
  go(600, 1.4, 1, { accuracy: 8, speed: false });
  expect((walked() - before) / 840).toBeGreaterThan(0.92);
  expect((walked() - before) / 840).toBeLessThan(1.1);
});

test('others see whole hundreds during the round and the exact number after it', () => {
  go(200, 1.4, 0, { accuracy: 5, speed: true });
  const other = () => viewFor(s, 'b', now).players.find((p) => p.id === 'a')!;
  expect(stepsOf(other().walkedM!) % 100).toBe(0);
  expect(other().walkedM!).toBeLessThanOrEqual(walked());
  act(s, 'a', { type: 'end' }, ctx());
  expect(other().walkedM).toBeUndefined();
  expect(viewFor(s, 'b', now).summary!.find((r) => r.id === 'a')!.distanceM).toBe(walked());
});

test('totals count each round once, by day, and never shrink', () => {
  const w = () => useWalk.getState();
  w().record('x:1', 300);
  w().record('x:1', 300);
  w().record('x:1', 450);
  w().record('x:1', 100);
  w().record('x:2', 50);
  expect([w().totalM, w().games, walkedToday(w().day)]).toEqual([500, 2, 500]);
  w().adopt({ totalDistanceM: 200, totalGames: 1, optInCommunity: false });
  expect(w().totalM).toBe(500);
  w().adopt({ totalDistanceM: 9000, totalGames: 7, optInCommunity: true });
  w().record('x:3', 10);
  expect([w().totalM, w().games]).toEqual([9010, 8]);
  expect(walkedToday({ date: '2020-01-01', m: 5 })).toBe(0);
  w().wipe();
  expect(w().totalM).toBe(0);
});

test('percentages, goals and the crown', () => {
  expect(stepsOf(EARTH_M)).toBe(53_433_333);
  expect([0, 10, 1200, 40_000, EARTH_M / 3, EARTH_M - 1, EARTH_M].map(earthPercent)).toEqual(['0%', '\u2066<0.0001%\u2069', '0.0029%', '0.0998%', '33.33%', '99.99%', '100%']);
  expect(nextWalk(0)).toMatchObject({ at: 1000, part: 0 });
  expect(nextWalk(3000)).toMatchObject({ at: 5000, part: 0.5 });
  expect(nextWalk(EARTH_M)).toBeNull();
  expect(nextGoal(JOURNEY, 37_000)).toMatchObject({ key: 'ms2', from: 14_000, at: 60_000, part: 0.5 });
  expect([0, EARTH_M - 1, EARTH_M, EARTH_M * 2.5].map(lapsOf)).toEqual([0, 0, 1, 2]);
  expect([0, 7350, 12_345_600].map(km2)).toEqual(['0.00', '7.35', '12,346']);
  expect(JOURNEY.every(([, d], i) => !i || d > JOURNEY[i - 1][1])).toBe(true);
  const w = (id: string, steps: number) => ({ id, name: id, steps });
  expect(rankSteps([w('a', 5), w('b', 9)]).top?.id).toBe('b');
  expect(rankSteps([w('a', 9), w('b', 9)]).top).toBeNull();
  expect(rankSteps([w('a', 0)]).top).toBeNull();
});
