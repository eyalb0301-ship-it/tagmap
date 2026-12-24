import { expect, test } from 'vitest';
import { destination, fromDelta, GpsFilter, haveOf, sameView, toDelta, type Held, type PlayerView, type PositionFix } from '@/engine';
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
  expect(run(g, 116_000, 14, (t) => at(60, t))).toBe(5);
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

/** Everything, with positions at the precision they are sent in and without the times that nobody sees during a round. */
const strip = (v: PlayerView) => JSON.parse(JSON.stringify({ ...v, footprints: [], pins: [] }), (k, x) =>
  (['lat', 'lng'].includes(k) ? +x.toFixed(5) : ['timeHiderS', 'timeSeekerS'].includes(k) ? 0 : k === 'stamina' ? Math.round(x) : x));

test('small answers rebuild exactly the full view, and pace never misses a deadline', async () => {
  const store = new MemoryStore();
  for (const id of ['a', 'b']) await store.updateProfile(id, { nickname: id, ageVerified: true });
  const lobby = await createLobby(store, 'a', { center: C });
  await joinLobby(store, 'b', lobby.code);

  const first = await sync(store, lobby.id, 'b', null);
  const d1 = toDelta(first);
  const held = { view: fromDelta(d1, null)!, key: d1.key, sig: d1.sig };
  expect(strip(held.view)).toEqual(strip(first));

  const same = toDelta(await sync(store, lobby.id, 'b', null), haveOf(held));
  expect(same.config).toBeUndefined();
  expect(JSON.stringify(same).length).toBeLessThan(JSON.stringify(first).length * 0.25);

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
  const d3 = toDelta(later, haveOf({ view, key: d2.key, sig: d2.sig }));
  expect(d3.events).toHaveLength(1);
  expect(strip(fromDelta(d3, { view, key: d2.key, sig: d2.sig })!)).toEqual(strip(later));
  // Pieces that belong to something else are refused rather than mixed.
  expect(fromDelta(d3, null)).toBeNull();
  expect(fromDelta(d3, held)).toBeNull();

  const quiet = { live: true, still: true, running: false, hidden: false };
  const now = later.now;
  const hunt = { ...later, status: 'active' as const, huntStartsAt: now - 1, endsAt: now + 600_000 };
  const hider = { ...hunt, me: { ...later.me!, role: 'hider' as const } };
  expect(nextSyncIn(hider, now, quiet)).toBe(4500);
  expect(nextSyncIn({ ...hider, me: { ...hider.me, role: 'seeker' } }, now, quiet)).toBe(4500);
  expect(nextSyncIn(hider, now, { ...quiet, still: false })).toBe(3000);
  expect(nextSyncIn(hider, now, { ...quiet, still: false, running: true })).toBe(1800);
  expect(nextSyncIn(hider, now, { ...quiet, live: false })).toBe(1800);
  expect(nextSyncIn({ ...hider, me: { ...hider.me, freeze: { phase: 'warning', until: now + 5000, moved: false } } }, now, quiet)).toBe(1800);
  expect(nextSyncIn({ ...hider, endsAt: now + 900 }, now, quiet)).toBe(980);
});

test('while people walk, only what changed is sent, and the phone still ends up with the whole picture', async () => {
  const store = new MemoryStore();
  for (const id of ['a', 'b', 'c']) await store.updateProfile(id, { nickname: `name-${id}`, ageVerified: true });
  const { id, code } = await createLobby(store, 'a', { center: C });
  for (const p of ['b', 'c']) await joinLobby(store, p, code);
  for (const [userId, role] of [['a', 'seeker'], ['b', 'hider'], ['c', 'seeker']] as const) await perform(store, id, 'a', { type: 'set_role', userId, role });
  await perform(store, id, 'a', { type: 'start' });
  const held: Record<string, Held | null> = { a: null, b: null, c: null };
  let bytes = 0;
  let whole = 0;
  for (let i = 0; i < 40; i++) {
    // Three seconds go by.
    const { state, version } = (await store.load(id))!;
    state.lastTickAt -= 3000;
    if (i === 3) state.huntStartsAt = Date.now() - 1;
    for (const l of Object.values(state.locations)) l.at -= 3000;
    await store.commit(state, version);
    for (const p of ['a', 'b', 'c']) {
      const v = await sync(store, id, p, p === 'b' ? at(40 + i * 11, Date.now(), 3.6) : at(i * 3, Date.now(), 1.2));
      const base = held[p];
      const d = toDelta(v, base && haveOf(base));
      if (d.partial) {
        bytes += JSON.stringify(d).length;
        whole += JSON.stringify(v).length;
      }
      const now = fromDelta(d, base)!;
      held[p] = { view: now, key: d.key, sig: d.sig };
      expect(now.pins.map((x) => [x.nickname, x.role])).toEqual(v.pins.map((x) => [x.nickname, x.role]));
      expect(now.footprints.map((f) => f.createdAt)).toEqual(v.footprints.map((f) => f.createdAt));
      expect(now.drops.map((x) => x.id)).toEqual(v.drops.map((x) => x.id));
      expect(now.me).toMatchObject({ id: p, nickname: `name-${p}`, role: v.me!.role });
      if (p === 'b') {
        expect([now.pins, now.reveals, now.flares]).toEqual([[], [], []]);
        expect(JSON.stringify(d)).not.toContain('"pins":[{');
      }
    }
  }
  expect(held.a!.view.footprints.length).toBeGreaterThan(3);
  expect(bytes / whole).toBeLessThan(0.3);
  // Nobody did anything: next to nothing to send, and nothing to draw.
  const first = toDelta(await sync(store, id, 'b', null), haveOf(held.b!));
  const settled = { view: fromDelta(first, held.b)!, key: first.key, sig: first.sig };
  const again = toDelta(await sync(store, id, 'b', null), haveOf(settled));
  // Footprints of the last few seconds are repeated, in case a server's clock was slightly behind.
  delete again.prints;
  expect(Object.keys(again).sort()).toEqual(['key', 'now', 'partial', 'sig']);
  const footprints: PlayerView['footprints'] = [];
  expect(sameView({ ...settled.view, footprints }, { ...fromDelta(again, settled)!, footprints })).toBe(true);
});

test('unusable readings are ignored, but a weak signal is better than none', () => {
  const f = new GpsFilter();
  const good = f.push(at(0, 0));
  expect(f.push(at(25, 1000, 0, 60))).toBe(good);
  expect(f.push(at(3, 2000, 15))).toBe(good);
  expect(f.push(at(4, 3000, 1)).at).toBe(3000);
  expect(f.push(at(20, 20_000, 1, 60)).accuracy).toBe(60);
});
