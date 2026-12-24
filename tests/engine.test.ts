import { beforeEach, describe, expect, test } from 'vitest';
import {
  act, addPlayer, boundaryAt, createGame, defaultConfig, destination, getPlayer, GpsFilter, grantPowerup, haversine, inZone, offsetCenter,
  fromDelta, haveOf, pointInPolygon, removePlayer, reportPosition, toDelta, spawnDrop, spawnMission, tick, viewFor, bearing, circleRing, joinCode, configSchema,
  type GameState, type LatLng, type PlayerView,
} from '@/engine';
import { project } from '@/server/project';
import { seeded } from './rng';

const C = { lat: 32.1, lng: 34.8 };
let now = 0;
let rng = seeded(1);
let s: GameState;
const ctx = () => ({ now, rng });
const put = (id: string, p: LatLng, speed = 0) => reportPosition(s, id, { ...p, accuracy: 5, speed, at: now }, ctx());
const wait = (sec: number, step = 1) => {
  for (let i = 0; i < sec; i += step) {
    now += step * 1000;
    tick(s, ctx());
  }
};
const at = (deg: number, m: number) => destination(C, deg, m);
const view = (id: string) => viewFor(s, id, now);
const code = (fn: () => void) => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return 'no error';
};

/** Two hiders (h1, h2) and two seekers (s1, s2), hunt already on. */
beforeEach(() => {
  now = 1_000_000;
  rng = seeded(1);
  s = createGame({ code: 'ABCDEF', host: { id: 'h1', nickname: 'H1' }, config: { ...defaultConfig(C), headStartS: 30, missionsEnabled: false, powerupsEnabled: false } }, ctx());
  addPlayer(s, { id: 'h2', nickname: 'H2', role: 'hider' }, ctx());
  addPlayer(s, { id: 's1', nickname: 'S1', role: 'seeker' }, ctx());
  addPlayer(s, { id: 's2', nickname: 'S2', role: 'seeker' }, ctx());
  act(s, 'h1', { type: 'start' }, ctx());
  now += 1000;
  put('h1', at(0, 100));
  put('h2', at(90, 100));
  put('s1', at(186, 100));
  put('s2', at(276, 100));
  wait(30);
});

describe('geometry', () => {
  test('distance, bearing and destination agree', () => {
    const p = destination(C, 73, 250);
    expect(haversine(C, p)).toBeCloseTo(250, 1);
    expect(bearing(C, p)).toBeCloseTo(73, 1);
    expect(haversine({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111195, -1);
  });
  test('polygons and rings', () => {
    const sq = [0, 90, 180, 270].map((b) => at(b, 50));
    expect(pointInPolygon(C, sq)).toBe(true);
    expect(pointInPolygon(at(45, 60), sq)).toBe(false);
    const ring = circleRing(C, 100);
    expect(ring[0]).toEqual(ring.at(-1));
  });
  test('join codes are six unambiguous characters', () => {
    for (let i = 0; i < 200; i++) expect(joinCode(rng)).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});

describe('visibility: nobody learns a position they should not', () => {
  const ids = (v: PlayerView) => v.pins.map((p) => p.userId).sort();
  test('seekers see only seekers, hiders see nobody', () => {
    expect(ids(view('s1'))).toEqual(['s2']);
    expect(ids(view('h1'))).toEqual([]);
  });
  test('no hider coordinate appears anywhere in the seeker payload', () => {
    act(s, 's1', { type: 'reveal' }, ctx());
    const json = JSON.stringify(view('s1'));
    for (const id of ['h1', 'h2']) {
      expect(json).not.toContain(String(s.locations[id].lat));
      expect(json).not.toContain(String(s.locations[id].lng));
    }
    expect(json).not.toContain('targetUserId');
    expect(json).not.toContain('isFake');
  });
  test('no seeker coordinate appears in the hider payload, nor their cooldowns', () => {
    const v = view('h1');
    const json = JSON.stringify(v);
    for (const id of ['s1', 's2', 'h2']) expect(json).not.toContain(String(s.locations[id].lat));
    expect(v.abilities).toBeNull();
    expect(v.reveals).toEqual([]);
  });
  test('hiders see only themselves, whatever else is going on', () => {
    const others = ['s1', 's2', 'h2'];
    grantPowerup(s, getPlayer(s, 'h1')!, 'lookout', ctx()); // left over from an older game
    expect(view('h1').powerups).toEqual([]);
    expect(code(() => act(s, 'h1', { type: 'use_powerup', powerupId: s.powerups[0].id }, ctx()))).toBe('no_powerup');
    grantPowerup(s, getPlayer(s, 's1')!, 'flare', ctx());
    act(s, 's1', { type: 'use_powerup', powerupId: view('s1').powerups[0].id }, ctx());
    act(s, 's1', { type: 'reveal' }, ctx());
    const m = spawnMission(s, ctx(), s.locations.h2);
    tick(s, ctx());
    expect(m.status).toBe('holding');
    for (const id of others) s.locations[id].speed = 3;
    s.penaltyUntil = now + 60_000;
    const v = view('h1');
    expect([v.pins, v.reveals, v.flares, v.footprints]).toEqual([[], [], [], []]);
    // Another hider is at the mission: not said, neither as a status nor as an event.
    expect([v.mission?.status, v.mission?.startedHoldingAt]).toEqual(['pending', null]);
    expect(v.events.some((e) => e.type === 'mission_holding')).toBe(false);
    expect(view('h2').mission?.status).toBe('holding');
    const seeker = view('s2');
    expect(seeker.mission?.status).toBe('holding');
    expect(ids(seeker)).toEqual(['h1', 'h2', 's1']);
    expect([seeker.reveals.length, seeker.flares.length]).toEqual([2, 1]);
    // The same rule fills the database column that direct reads are checked against.
    for (const l of project(s, now).locations) expect(l.visible_to).not.toEqual(expect.arrayContaining(['h1']));
  });
  test('changing sides changes what is seen at once, in both directions', () => {
    act(s, 's1', { type: 'reveal' }, ctx());
    expect(ids(view('h1'))).toEqual([]);
    put('s1', s.locations.h1);
    act(s, 's1', { type: 'catch', targetId: 'h1' }, ctx());
    expect(ids(view('h1'))).toEqual(['s1', 's2']);
    expect(view('h1').reveals).toHaveLength(1);
    const caught = toDelta(view('h1'));
    // A new round makes them a hider again. The phone must drop everything it held, not merge into it.
    for (const type of ['end', 'rematch', 'start'] as const) act(s, s.hostId, { type }, ctx());
    const held = { view: fromDelta(caught, null)!, key: caught.key, sig: caught.sig };
    const d = toDelta(view('h1'), haveOf(held));
    expect(d.partial).toBeUndefined();
    const v = fromDelta(d, held)!;
    expect([v.me?.role, v.me?.location, v.pins, v.reveals]).toEqual(['hider', null, [], []]);
  });
  test('the item inside a supply drop is not disclosed', () => {
    spawnDrop(s, ctx(), at(45, 60));
    expect(Object.keys(view('s1').drops[0]).sort()).toEqual(['id', 'lat', 'lng']);
  });
  test('positions are wiped when the round ends or a player leaves', () => {
    removePlayer(s, 'h2', ctx());
    expect(s.locations.h2).toBeUndefined();
    act(s, s.hostId, { type: 'end' }, ctx());
    expect(s.locations).toEqual({});
  });
});

describe('reveal', () => {
  test('the hider is inside the circle but never at its centre', () => {
    for (let i = 0; i < 2000; i++) {
      const d = haversine(offsetCenter(C, 60, rng), C);
      expect(d).toBeGreaterThan(17.9);
      expect(d).toBeLessThan(51.1);
    }
  });
  test('circles stay pinned after the hider moves; cooldown is shared by the team', () => {
    act(s, 's1', { type: 'reveal' }, ctx());
    const before = view('s2').reveals;
    expect(before).toHaveLength(2);
    now += 10_000;
    put('h1', at(20, 140), 3);
    tick(s, ctx());
    expect(view('s2').reveals).toEqual(before);
    expect(code(() => act(s, 's2', { type: 'reveal' }, ctx()))).toBe('cooldown');
    expect(code(() => act(s, 'h1', { type: 'reveal' }, ctx()))).toBe('not_seeker');
  });
  test('reveal boost halves the circle and the running cooldown', () => {
    act(s, 's1', { type: 'reveal' }, ctx());
    grantPowerup(s, getPlayer(s, 's2')!, 'reveal_boost', ctx());
    act(s, 's2', { type: 'use_powerup', powerupId: view('s2').powerups[0].id }, ctx());
    expect(s.revealReadyAt - now).toBe(45_000);
    wait(46);
    act(s, 's1', { type: 'reveal' }, ctx());
    expect(view('s1').reveals[0].radiusM).toBe(30);
  });
});

describe('freeze', () => {
  test('any seeker in range counts; warning, frozen, free', () => {
    put('s2', at(0, 120)); // beside h1; s1, who presses, is far away
    act(s, 's1', { type: 'freeze' }, ctx());
    expect(view('h1').me!.freeze?.phase).toBe('warning');
    expect(view('h2').me!.freeze).toBeNull();
    wait(6);
    expect(view('h1').me!.freeze?.phase).toBe('frozen');
    wait(20);
    expect(view('h1').me!.freeze).toBeNull();
    expect(view('h1').events.map((e) => e.type)).toEqual(expect.arrayContaining(['freeze_warning', 'frozen', 'freeze_over']));
  });
  test('moving while frozen gives you away', () => {
    put('s2', at(0, 120));
    act(s, 's1', { type: 'freeze' }, ctx());
    wait(6);
    now += 5000;
    put('h1', at(0, 160), 4);
    tick(s, ctx());
    expect(view('s1').pins.find((p) => p.userId === 'h1')?.reason).toBe('exposed');
  });
  test('a ward absorbs exactly one freeze', () => {
    grantPowerup(s, getPlayer(s, 'h1')!, 'ward', ctx());
    act(s, 'h1', { type: 'use_powerup', powerupId: view('h1').powerups[0].id }, ctx());
    put('s2', at(0, 120));
    act(s, 's1', { type: 'freeze' }, ctx());
    expect(view('h1').me!.freeze).toBeNull();
    expect(view('h1').me!.wardActive).toBe(false);
    wait(121);
    act(s, 's1', { type: 'freeze' }, ctx());
    expect(view('h1').me!.freeze?.phase).toBe('warning');
  });
});

describe('catch and win', () => {
  test('a caught hider becomes a seeker at once; last catch ends the round', () => {
    put('s1', at(0, 104));
    act(s, 's1', { type: 'catch', targetId: 'h1' }, ctx());
    expect(getPlayer(s, 'h1')).toMatchObject({ role: 'seeker', isCaught: true, caughtBy: 's1' });
    expect(s.status).toBe('active');
    put('h1', at(90, 104));
    act(s, 'h1', { type: 'catch', targetId: 'h2' }, ctx());
    expect(s).toMatchObject({ status: 'ended', winner: 'seeker', endReason: 'all_caught' });
  });
  test('claims from across the park are refused, and probing is throttled', () => {
    expect(code(() => act(s, 's1', { type: 'catch', targetId: 'h1' }, ctx()))).toBe('too_far');
    expect(code(() => act(s, 's1', { type: 'catch', targetId: 'h2' }, ctx()))).toBe('cooldown');
    expect(code(() => act(s, 's1', { type: 'catch', targetId: 's2' }, ctx()))).toBe('not_catchable');
  });
  test('one surviving hider wins for the hiders when the clock runs out', () => {
    put('s1', at(0, 104));
    act(s, 's1', { type: 'catch', targetId: 'h1' }, ctx());
    now = s.endsAt!;
    tick(s, ctx());
    expect(s).toMatchObject({ status: 'ended', winner: 'hider', endReason: 'time' });
  });
  test('the round ends if a whole team leaves, and hosting passes on', () => {
    act(s, 'h1', { type: 'leave' }, ctx());
    expect(s.hostId).toBe('h2');
    act(s, 'h2', { type: 'leave' }, ctx());
    expect(s.winner).toBe('seeker');
  });
});

describe('stamina and footprints', () => {
  const run = (sec: number, mps: number) => {
    for (let i = 0; i < sec; i++) {
      now += 1000;
      const l = s.locations.h1;
      put('h1', destination(l, i % 40 < 20 ? 90 : 270, mps), mps);
      tick(s, ctx());
    }
  };
  test('running drains stamina and leaves prints seekers can see', () => {
    run(20, 3.5);
    const v = view('h1').me!;
    expect(v.isRunning).toBe(true);
    expect(v.stamina).toBeLessThan(65);
    expect(view('s1').footprints.length).toBeGreaterThan(4);
    expect(view('h2').footprints).toEqual([]);
    run(15, 3.5);
    expect(view('h1').events.some((e) => e.type === 'low_stamina')).toBe(true);
  });
  test('walking leaves nothing and restores stamina', () => {
    run(20, 3.5);
    const tired = getPlayer(s, 'h1')!.stamina;
    const prints = s.footprints.length;
    run(25, 1.3);
    expect(getPlayer(s, 'h1')!.stamina).toBeGreaterThan(tired + 15);
    expect(s.footprints.length).toBeLessThanOrEqual(prints + 2);
  });
  test('a decoy trail looks real to seekers and heads away from the player', () => {
    run(6, 1.4); // heading east
    grantPowerup(s, getPlayer(s, 'h1')!, 'fake_footprints', ctx());
    const from = { ...s.locations.h1 };
    act(s, 'h1', { type: 'use_powerup', powerupId: view('h1').powerups[0].id }, ctx());
    wait(35);
    const seen = view('s1').footprints;
    expect(seen).toHaveLength(11);
    expect(seen.some((f) => 'decoy' in f)).toBe(false);
    expect(view('h1').footprints.every((f) => f.decoy)).toBe(true);
    expect(Math.abs(bearing(from, seen.at(-1)!) - 270)).toBeLessThan(90);
  });
  test('GPS jumps are not counted as running or distance', () => {
    const d = getPlayer(s, 'h1')!.stats.distanceM;
    now += 1000;
    put('h1', at(0, 180), 0);
    s.locations.h1.speed = 0;
    now += 1000;
    reportPosition(s, 'h1', { ...at(0, 60), accuracy: 5, speed: null, at: now }, ctx());
    tick(s, ctx());
    expect(getPlayer(s, 'h1')!.isRunning).toBe(false);
    expect(getPlayer(s, 'h1')!.stats.distanceM).toBeLessThan(d + 90);
  });
});

describe('leaving in the middle', () => {
  const said = () => s.chat!.map((m) => (m.kind === 'system' ? `${m.what} ${m.name ?? ''}`.trim() : ''));
  test('the host hands over to someone who is connected, and the chat says so', () => {
    const old = s.hostId;
    const rest = s.players.filter((p) => p.id !== old);
    for (const p of rest) p.lastSeenAt = now - 60_000;
    rest[2].lastSeenAt = now;
    act(s, old, { type: 'leave' }, ctx());
    expect(s.hostId).toBe(rest[2].id);
    expect(said().slice(-2)).toEqual([expect.stringMatching(/^left/), `host ${rest[2].nickname}`]);
    expect(s.status).toBe('active');
    act(s, s.hostId, { type: 'end' }, ctx());
    expect(s.status).toBe('ended');
  });
  test('an empty side ends the round, and an empty lobby breaks nothing', () => {
    const again = structuredClone(s);
    for (const id of ['s1', 's2']) act(s, id, { type: 'leave' }, ctx());
    expect(s).toMatchObject({ status: 'ended', winner: 'hider', endReason: 'no_seekers' });
    s = again;
    for (const id of ['h1', 'h2']) act(s, id, { type: 'leave' }, ctx());
    expect(s).toMatchObject({ status: 'ended', winner: 'seeker', endReason: 'no_hiders' });
    for (const id of ['s1', 's2']) act(s, id, { type: 'leave' }, ctx());
    expect([s.players, s.hostId, s.locations]).toEqual([[], '', {}]);
  });
});

describe('missions', () => {
  test('holding to the end rewards the holder; seekers see the hold', () => {
    s.config.powerupsEnabled = true;
    s.nextDropAt = Infinity;
    const m = spawnMission(s, ctx(), at(0, 100));
    wait(1);
    expect(view('s1').mission?.status).toBe('holding');
    wait(31);
    expect(m.status).toBe('completed');
    expect(view('h1').powerups).toHaveLength(1);
    expect(s.penaltyUntil).toBe(0);
  });
  test('leaving early resets the hold; coming back starts over', () => {
    const m = spawnMission(s, ctx(), at(0, 100));
    wait(20);
    put('h1', at(0, 20));
    wait(3);
    expect(m.status).toBe('holding'); // short GPS dropouts are forgiven
    wait(4);
    expect(m).toMatchObject({ status: 'pending', startedHoldingAt: null });
  });
  test('nobody starts in time: 60 seconds of exact live pins for every free hider', () => {
    const m = spawnMission(s, ctx(), at(200, 150));
    now = m.deadlineAt;
    tick(s, ctx());
    expect(m.status).toBe('failed');
    const pins = view('s1').pins.filter((p) => p.reason === 'penalty');
    expect(pins.map((p) => p.userId).sort()).toEqual(['h1', 'h2']);
    expect(pins[0].lat).toBe(s.locations.h1.lat);
    expect(view('h1').me!.exposed).toBe(true);
    wait(61);
    expect(view('s1').pins.map((p) => p.userId)).toEqual(['s2']);
  });
  test('a hold begun before the deadline may finish after it, but not be abandoned', () => {
    const m = spawnMission(s, ctx(), at(0, 100));
    m.deadlineAt = now + 5000;
    wait(10);
    expect(m.status).toBe('holding');
    put('h1', at(0, 20));
    wait(8);
    expect(m.status).toBe('failed');
  });
});

describe('supply drops, flares, boundary', () => {
  test('walking up collects a crate, always with an item the collector can use', () => {
    for (const [id, role] of [['h1', 'hider'], ['s1', 'seeker']] as const) {
      for (let i = 0; i < 4; i++) spawnDrop(s, ctx(), s.locations[id]);
      wait(5);
      const types = view(id).powerups.map((p) => p.type);
      expect(types).toHaveLength(4);
      const bad = role === 'hider' ? ['reveal_boost', 'flare', 'lookout'] : ['lookout', 'ward', 'fake_footprints'];
      expect(types.filter((t) => bad.includes(t))).toEqual([]);
    }
  });
  test('a flare spotlights moving opponents, not still ones', () => {
    grantPowerup(s, getPlayer(s, 's1')!, 'flare', ctx());
    const id = view('s1').powerups[0].id;
    expect(code(() => act(s, 's1', { type: 'use_powerup', powerupId: id, target: at(0, 100) }, ctx()))).toBe('flare_range');
    put('s1', at(0, 10));
    act(s, 's1', { type: 'use_powerup', powerupId: id, target: at(0, 100) }, ctx());
    expect(view('s2').pins.map((p) => p.userId)).toEqual(['s1']);
    s.locations.h1.speed = 1.5;
    expect(view('s2').pins.find((p) => p.userId === 'h1')?.reason).toBe('flare');
    expect(view('h2').flares).toEqual([]);
  });
  test('the boundary shrinks in steps and warns; staying outside exposes a hider', () => {
    s.config.shrinkingEnabled = true;
    expect(boundaryAt(s, now).radiusM).toBe(200);
    now = s.huntStartsAt! + 220_000;
    tick(s, ctx());
    expect(view('h1').events.some((e) => e.type === 'shrink_warning')).toBe(true);
    now = s.huntStartsAt! + 275_000;
    expect(boundaryAt(s, now).radiusM).toBeCloseTo(160);
    put('h1', at(0, 195));
    wait(1);
    expect(view('h1').me!.outsideSince).not.toBeNull();
    expect(view('s1').pins.some((p) => p.userId === 'h1')).toBe(false);
    wait(21);
    expect(view('s1').pins.find((p) => p.userId === 'h1')?.reason).toBe('outside');
  });
  test('missions and drops never land in a forbidden zone', () => {
    s.config.zones = [{ id: 'z', label: 'Lake', kind: 'circle', center: at(0, 60), radiusM: 70 }];
    for (let i = 0; i < 300; i++) {
      const m = spawnMission(s, ctx());
      expect(inZone(m.center, s.config.zones[0])).toBe(false);
      expect(haversine(m.center, C)).toBeLessThan(200);
    }
  });
});

describe('lobby rules', () => {
  test('host-only actions, capacity, config validation', () => {
    act(s, 'h1', { type: 'end' }, ctx());
    act(s, 'h1', { type: 'rematch' }, ctx());
    expect(s).toMatchObject({ status: 'setup', round: 2 });
    expect(code(() => act(s, 's1', { type: 'start' }, ctx()))).toBe('not_host');
    expect(code(() => act(s, 's1', { type: 'kick', userId: 'h2' }, ctx()))).toBe('not_host');
    act(s, 's1', { type: 'set_role', userId: 's1', role: 'hider' }, ctx());
    act(s, 's2', { type: 'set_role', userId: 's2', role: 'hider' }, ctx());
    expect(code(() => act(s, 'h1', { type: 'start' }, ctx()))).toBe('need_both_teams');
    act(s, 'h1', { type: 'auto_balance' }, ctx());
    expect(s.players.filter((p) => p.role === 'seeker')).toHaveLength(2);
    s.config.maxPlayers = 4;
    expect(code(() => addPlayer(s, { id: 'x', nickname: 'X' }, ctx()))).toBe('lobby_full');
    expect(configSchema.safeParse({ ...s.config, radiusM: 5 }).success).toBe(false);
    expect(configSchema.safeParse(s.config).success).toBe(true);
  });
});

test('GPS filter smooths jitter, rejects a spike, and follows a real move', () => {
  const f = new GpsFilter();
  const noise = seeded(4);
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    const p = f.push({ ...destination(C, noise() * 360, noise() * 10), accuracy: 12, speed: 0, at: i * 1000 });
    if (i > 10) worst = Math.max(worst, haversine(p, C));
  }
  expect(worst).toBeLessThan(6);
  expect(haversine(f.push({ ...at(0, 300), accuracy: 8, speed: 0, at: 60_000 }), C)).toBeLessThan(6);
  let last = C;
  for (let i = 61; i < 70; i++) last = f.push({ ...at(0, 300), accuracy: 8, speed: 0, at: i * 1000 });
  expect(haversine(last, at(0, 300))).toBeLessThan(5);
});
