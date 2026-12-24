/** Runs the real migration in an embedded Postgres and checks what each role can actually read. */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, test } from 'vitest';
import {
  act, addPlayer, createGame, defaultConfig, destination, grantPowerup, getPlayer, reportPosition, spawnDrop, spawnMission, tick, uuid, type GameState,
} from '@/engine';
import { project } from '@/server/project';
import { seeded } from './rng';

const C = { lat: 32.1, lng: 34.8 };
const [H1, H2, S1, S2, OUT] = Array.from({ length: 5 }, uuid);
let db: PGlite;
let s: GameState;
let version = 0;
let now = Date.now();
const ctx = () => ({ now, rng: seeded(9) });

const commit = async (expected = version) => {
  const p = project(s, now);
  const r = await db.query<{ ok: boolean }>('select commit_lobby($1, $2, $3, true) ok', [expected, { ...s, outbox: [] }, p]);
  if (r.rows[0].ok) {
    version = expected + 1;
    s.outbox = [];
  }
  return r.rows[0].ok;
};
/** Run a query as a signed-in browser would. */
const as = async <T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []) =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('request.uid', $1, true)`, [uid]);
    await tx.exec('set local role authenticated');
    return (await tx.query<T>(sql, params)).rows;
  });
const put = (id: string, deg: number, m: number) => reportPosition(s, id, { ...destination(C, deg, m), accuracy: 5, speed: 0, at: now }, ctx());

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    grant usage on schema auth to authenticated; grant usage on schema public to anon, authenticated, service_role;
    create schema realtime; create table realtime.messages (extension text, topic text); alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$ select current_setting('request.topic', true) $$;
    create table realtime.sent (payload jsonb, event text, topic text);
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as
      $$ insert into realtime.sent values (payload, event, topic) $$;`);
  await db.exec(readFileSync(new URL('../supabase/migrations/0001_tagmap.sql', import.meta.url), 'utf8'));
  const second = readFileSync(new URL('../supabase/migrations/0002_hiders_see_themselves.sql', import.meta.url), 'utf8');
  // Every build runs it again.
  for (let i = 0; i < 2; i++) await db.exec(second);
  for (const id of [H1, H2, S1, S2, OUT]) {
    await db.query('insert into auth.users values ($1)', [id]);
    await db.query('insert into profiles (id, nickname) values ($1, $2)', [id, id.slice(0, 5)]);
  }
  s = createGame({ code: 'ABC234', host: { id: H1, nickname: 'H1' }, config: { ...defaultConfig(C), headStartS: 30,
    zones: [{ id: 'z', label: 'Lake', kind: 'circle', center: destination(C, 200, 150), radiusM: 20 },
      { id: 'y', label: 'Road', kind: 'polygon', points: [0, 90, 180].map((b) => destination(C, b, 20)) }] } }, ctx());
  addPlayer(s, { id: H2, nickname: 'H2', role: 'hider' }, ctx());
  addPlayer(s, { id: S1, nickname: 'S1', role: 'seeker' }, ctx());
  addPlayer(s, { id: S2, nickname: 'S2', role: 'seeker' }, ctx());
  expect(await commit(0)).toBe(true);
  act(s, H1, { type: 'start' }, ctx());
  now += 31_000;
  put(H1, 0, 100); put(H2, 90, 100); put(S1, 180, 100); put(S2, 270, 100);
  tick(s, ctx());
  spawnMission(s, ctx());
  spawnDrop(s, ctx());
  grantPowerup(s, getPlayer(s, H1)!, 'ward', ctx());
  act(s, S1, { type: 'reveal' }, ctx());
  s.footprints.push({ id: uuid(), userId: H1, ...C, heading: 0, isFake: true, createdAt: now, expiresAt: now + 9e4 });
  expect(await commit()).toBe(true);
});

test('a stale commit is refused and changes nothing', async () => {
  expect(await commit(version - 1)).toBe(false);
  expect((await db.query<{ version: number }>('select version from lobby_state')).rows[0].version).toBe(version);
});

test('live positions: only what the rules allow', async () => {
  const seen = async (u: string) => (await as<{ user_id: string }>(u, 'select user_id from player_locations')).map((r) => r.user_id).sort();
  expect(await seen(S1)).toEqual([S1, S2].sort());
  expect(await seen(H1)).toEqual([H1]);
  expect(await seen(OUT)).toEqual([]);
  s.penaltyUntil = now + 60_000;
  await commit();
  expect(await seen(S1)).toEqual([H1, H2, S1, S2].sort());
  expect(await seen(H1)).toEqual([H1]);
  s.penaltyUntil = 0;
  await commit();
  expect(await seen(S1)).toEqual([S1, S2].sort());
});

test('clues and footprints are for seekers; items and secrets stay hidden', async () => {
  expect(await as(S1, 'select id, offset_lat from reveal_clues')).toHaveLength(2);
  expect(await as(H1, 'select id from reveal_clues')).toEqual([]);
  expect(await as(S1, 'select id from footprints')).toHaveLength(1);
  expect(await as(H2, 'select id from footprints')).toEqual([]);
  expect(await as(H1, 'select id from player_powerups')).toHaveLength(1);
  expect(await as(S1, 'select id from player_powerups')).toEqual([]);
  for (const q of ['select is_fake from footprints', 'select user_id from footprints', 'select target_user_id from reveal_clues',
    'select powerup_type from supply_drops', 'select ward_active from lobby_players', 'select stamina from lobby_players', 'select state from lobby_state']) {
    await expect(as(S1, q), q).rejects.toThrow(/permission denied/);
  }
});

test('outsiders see nothing, and browsers can write nothing', async () => {
  for (const t of ['lobbies', 'forbidden_zones', 'replay_sessions', 'replay_samples']) expect(await as(OUT, `select * from ${t}`), t).toEqual([]);
  expect(await as(H1, 'select id from missions')).toHaveLength(1);
  expect(await as(OUT, 'select id from missions')).toEqual([]);
  for (const q of ['select status from missions', 'select current_holder_id from missions', 'select started_holding_at from missions', 'select visible_to from player_locations']) {
    await expect(as(H1, q), q).rejects.toThrow(/permission denied/);
  }
  expect(await as(H1, 'select id from forbidden_zones')).toHaveLength(2);
  for (const q of [`update lobby_players set role = 'seeker'`, `update profiles set total_games = 99`, `delete from lobbies`,
    `select commit_lobby(1, '{}', '{}', false)`, `select delete_player('${H1}')`, `select export_player('${H1}')`, `select cleanup_expired()`]) {
    await expect(as(H1, q), q).rejects.toThrow(/permission denied/);
  }
});

test('realtime nudges carry no game data', async () => {
  const { rows } = await db.query<{ payload: object; topic: string }>('select * from realtime.sent');
  expect(rows.length).toBeGreaterThan(1);
  expect(rows.every((r) => Object.keys(r.payload).join() === 'v' && r.topic === `lobby:${s.id}`)).toBe(true);
});

test('replays, statistics, erasing, export, deletion and cleanup', async () => {
  await db.query('update profiles set opt_in_replays = true, opt_in_stats = true, opt_in_community_distance = true where id = $1', [H1]);
  expect(await as(H1, 'select lobby_id from replay_sessions')).toEqual([]); // not while the round is live
  now += 5000;
  tick(s, ctx());
  act(s, H1, { type: 'end' }, ctx());
  await commit();
  const replay = async (u: string) => (await db.query<{ r: { samples: { userId: string; at: number }[] } | null }>('select get_replay($1, $2, 1) r', [u, s.id])).rows[0].r;
  const r = await replay(H1);
  expect(new Set(r!.samples.map((x) => x.userId)).size).toBe(4);
  expect(Math.abs(r!.samples.at(-1)!.at - now)).toBeLessThan(2);
  expect(await replay(OUT)).toBeNull();
  expect((await as(S1, 'select id from replay_samples')).length).toBeGreaterThan(0);

  const row = (user_id: string) => ({ user_id, distance_m: 750, time_hider_s: 10, time_seeker_s: 0, catches: 1, missions: 0, powerups_used: 0 });
  await db.query('select apply_round_stats($1)', [[row(H1), row(H2)]]);
  const totals = await db.query('select total_games, estimated_steps from profiles where id = any($1) order by total_games', [[H1, H2]]);
  expect(totals.rows).toEqual([{ total_games: 0, estimated_steps: 0 }, { total_games: 1, estimated_steps: 1000 }]);
  expect((await db.query('select total_distance_m from community_stats')).rows).toEqual([{ total_distance_m: 750 }]);

  await db.query('select erase_routes($1, $2, 1)', [H2, s.id]);
  expect((await replay(H1))!.samples.some((x) => x.userId === H2)).toBe(false);

  const { rows: [{ e }] } = await db.query<{ e: { profile: { id: string }; replaySamples: unknown[]; activeLobbies: unknown[] } }>('select export_player($1) e', [H1]);
  expect(e.profile.id).toBe(H1);
  expect(e.replaySamples.length).toBeGreaterThan(0);
  expect(e.activeLobbies).toHaveLength(1);

  await db.query('select delete_player($1)', [S2]);
  const left = await replay(H1);
  expect(JSON.stringify(left)).not.toContain(S2);

  await db.exec(`update lobbies set last_active_at = now() - interval '25 hours'; update replay_samples set expires_at = now() - interval '1 minute' where expires_at is not null;`);
  await db.query('select cleanup_expired()');
  expect((await db.query('select 1 from lobbies')).rows).toEqual([]);
  expect((await db.query('select 1 from player_locations')).rows).toEqual([]);
  expect(new Set((await replay(H1))!.samples.map((x) => x.userId))).toEqual(new Set([H1])); // opted in: kept
});
