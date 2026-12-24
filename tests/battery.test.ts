import { expect, test } from 'vitest';
import { destination, fromDelta, toDelta, type PlayerView, type PositionFix } from '@/engine';
import { PositionGate } from '@/lib/positionGate';
import { nextSyncIn } from '@/lib/syncPace';
import { MemoryStore } from '@/server/memoryStore';
import { createLobby, joinLobby, perform, sync } from '@/server/service';

const C = { lat: 31.78869, lng: 34.79119 };
const at = (m: number, t: number, speed: number | null = 0, accuracy = 6): PositionFix => ({ ...destination(C, 90, m), accuracy, speed, at: t });

/** Runs the gate as the sync loop does, and counts what it lets through. */
function run(gate: PositionGate, from: number, seconds: number, fix: (t: number) => PositionFix) {
  let n = 0;
  for (let t = from; t < from + seconds * 1000; t += 1800) {
    const f = fix(t);
    if (gate.worth(f, t)) {
      n++;
      gate.sent(f, t);
    }
  }
  return n;
}

test('standing still goes quiet, walking never does', () => {
  const g = new PositionGate();
  run(g, 0, 20, (t) => at(0, t));
  expect(g.still).toBe(true);
  // A minute of 2 m wobble: only the 15 s heartbeat.
  expect(run(g, 20_000, 60, (t) => at(t % 3600 ? 2 : 0, t))).toBeLessThanOrEqual(4);
  // Every fix of a walk is sent, with or without a speed from the phone.
  expect(run(g, 80_000, 18, (t) => at((t - 80_000) / 700, t, 1.4))).toBe(10);
  expect(run(g, 98_000, 18, (t) => at(26 + (t - 98_000) / 700, t, null))).toBe(10);
  // And several more after stopping, so the server sees the speed fall.
  expect(run(g, 116_000, 9, (t) => at(60, t))).toBe(5);
});

test('a clear change in accuracy is news; the same fix twice is not, even when forced', () => {
  const g = new PositionGate();
  run(g, 0, 20, (t) => at(0, t));
  expect(g.worth(at(0, 21_000, 0, 30), 21_000)).toBe(true);
  const f = at(1, 21_500);
  expect(g.worth(f, 21_500)).toBe(false);
  expect(g.worth(f, 21_500, true)).toBe(true);
  g.sent(f, 21_500);
  expect(g.worth(f, 60_000, true)).toBe(false);
});

const strip = (v: PlayerView) => JSON.parse(JSON.stringify({ ...v, footprints: [], pins: [] }));

test('small answers rebuild exactly the full view, and pace never misses a deadline', async () => {
  const store = new MemoryStore();
  for (const id of ['a', 'b']) await store.updateProfile(id, { nickname: id, ageVerified: true });
  const lobby = await createLobby(store, 'a', C);
  await joinLobby(store, 'b', lobby.code);

  const first = await sync(store, lobby.id, 'b', null);
  const d1 = toDelta(first);
  const held = { view: fromDelta(d1, null)!, key: d1.key };
  expect(strip(held.view)).toEqual(strip(first));

  const same = toDelta(await sync(store, lobby.id, 'b', null), { key: held.key, event: held.view.events.at(-1)?.id ?? 0 });
  expect(same.config).toBeUndefined();
  expect(JSON.stringify(same).length).toBeLessThan(JSON.stringify(first).length * 0.6);

  // New rules and a new status both bring everything again.
  await perform(store, lobby.id, 'a', { type: 'start' });
  const started = await sync(store, lobby.id, 'b', at(0, Date.now()));
  const d2 = toDelta(started, { key: held.key, event: 0 });
  expect(d2.config).toEqual(started.config);
  const view = fromDelta(d2, held)!;

  // Events added later arrive once, after the ones already held.
  const { state, version } = (await store.load(lobby.id))!;
  state.events.push({ id: state.nextEventId++, at: Date.now(), type: 'flare', audience: 'all', data: {} });
  await store.commit(state, version);
  const later = await sync(store, lobby.id, 'b', null);
  const d3 = toDelta(later, { key: d2.key, event: view.events.at(-1)!.id });
  expect(d3.events).toHaveLength(1);
  expect(strip(fromDelta(d3, { view, key: d2.key })!)).toEqual(strip(later));
  // Pieces that belong to something else are refused rather than mixed.
  expect(fromDelta(d3, null)).toBeNull();
  expect(fromDelta(d3, held)).toBeNull();

  const quiet = { live: true, still: true, hidden: false };
  const now = later.now;
  const hunt = { ...later, status: 'active' as const, huntStartsAt: now - 1, endsAt: now + 600_000 };
  const hider = { ...hunt, me: { ...later.me!, role: 'hider' as const } };
  expect(nextSyncIn(hider, now, quiet)).toBe(3600);
  expect(nextSyncIn(hider, now, { ...quiet, still: false })).toBe(1800);
  expect(nextSyncIn(hider, now, { ...quiet, live: false })).toBe(1800);
  expect(nextSyncIn({ ...hider, me: { ...hider.me, freeze: { phase: 'warning', until: now + 5000, moved: false } } }, now, quiet)).toBe(1800);
  expect(nextSyncIn({ ...hider, me: { ...hider.me, role: 'seeker' } }, now, quiet)).toBe(1800);
  expect(nextSyncIn({ ...hider, endsAt: now + 900 }, now, quiet)).toBe(980);
});
