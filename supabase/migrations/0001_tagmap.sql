-- TagMap schema.
--
-- Trust model: browsers never write game data. Every action goes through the Next.js API, which runs the rules
-- (src/engine) and calls commit_lobby() with the service role. commit_lobby() stores the authoritative state
-- and mirrors it into the tables below, where row level security decides what each player may read directly.

create type lobby_status as enum ('setup', 'head_start', 'active', 'ended');
create type player_role as enum ('hider', 'seeker');
create type powerup_type as enum ('lookout', 'ward', 'reveal_boost', 'fake_footprints', 'flare');
create type mission_status as enum ('pending', 'holding', 'completed', 'failed');

-- ───────── people ─────────

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null default '' check (char_length(nickname) <= 20),
  is_guest boolean not null default true,
  -- Only the outcome of the age check is stored. The date of birth never is.
  age_verified_at timestamptz,
  total_games integer not null default 0,
  total_distance_m double precision not null default 0,
  estimated_steps integer not null default 0,
  time_hider_s integer not null default 0,
  time_seeker_s integer not null default 0,
  catches_count integer not null default 0,
  missions_completed integer not null default 0,
  powerups_used integer not null default 0,
  opt_in_stats boolean not null default false,
  opt_in_replays boolean not null default false,
  opt_in_community_distance boolean not null default false,
  created_at timestamptz not null default now()
);

create table host_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  config jsonb not null,
  created_at timestamptz not null default now()
);
create index on host_presets (user_id);

-- ───────── live lobby ─────────

create table lobbies (
  id uuid primary key,
  join_code text not null unique check (join_code ~ '^[A-Z0-9]{6}$'),
  host_id uuid,
  status lobby_status not null default 'setup',
  round integer not null default 1,
  center_lat double precision not null,
  center_lng double precision not null,
  radius_m integer not null,
  shrinking_enabled boolean not null default false,
  shrink_interval_s integer not null,
  head_start_s integer not null,
  duration_s integer not null,
  missions_enabled boolean not null default true,
  powerups_enabled boolean not null default true,
  max_players integer not null default 10,
  freeze_range_m integer not null default 50,
  preset_name text,
  started_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);
create index on lobbies (last_active_at);

-- Authoritative engine state. No policy exists for it, so only the service role can touch it.
create table lobby_state (
  lobby_id uuid primary key references lobbies (id) on delete cascade,
  version bigint not null,
  state jsonb not null
);

create table lobby_players (
  id uuid primary key default gen_random_uuid(),
  lobby_id uuid not null references lobbies (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  nickname text not null,
  role player_role not null,
  is_caught boolean not null default false,
  caught_at timestamptz,
  caught_by uuid,
  frozen_until timestamptz,
  ward_active boolean not null default false,
  stamina real not null default 100,
  is_running boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (lobby_id, user_id)
);
create index on lobby_players (user_id);

create table player_locations (
  lobby_id uuid not null references lobbies (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy real not null,
  speed_mps real not null default 0,
  -- Who the rules allow to see THIS position. Written in the same statement as the position, so it cannot go stale.
  visible_to uuid[] not null default '{}',
  updated_at timestamptz not null,
  primary key (lobby_id, user_id)
);

create table forbidden_zones (
  id uuid primary key default gen_random_uuid(),
  lobby_id uuid not null references lobbies (id) on delete cascade,
  label text not null default '',
  polygon_geojson jsonb,
  center_lat double precision,
  center_lng double precision,
  radius_m real,
  check (polygon_geojson is not null or (center_lat is not null and center_lng is not null and radius_m is not null))
);
create index on forbidden_zones (lobby_id);

create table reveal_clues (
  id uuid primary key,
  lobby_id uuid not null references lobbies (id) on delete cascade,
  triggered_by uuid,
  target_user_id uuid not null,
  -- Circle centre after the random offset, never the hider's real position.
  offset_lat double precision not null,
  offset_lng double precision not null,
  radius_m real not null,
  created_at timestamptz not null,
  expires_at timestamptz not null
);
create index on reveal_clues (lobby_id);

create table footprints (
  id uuid primary key,
  lobby_id uuid not null references lobbies (id) on delete cascade,
  user_id uuid not null,
  lat double precision not null,
  lng double precision not null,
  heading real not null default 0,
  is_fake boolean not null default false,
  created_at timestamptz not null,
  expires_at timestamptz not null
);
create index on footprints (lobby_id);

create table missions (
  id uuid primary key,
  lobby_id uuid not null references lobbies (id) on delete cascade,
  center_lat double precision not null,
  center_lng double precision not null,
  radius_m real not null,
  deadline_at timestamptz not null,
  hold_duration_s integer not null,
  current_holder_id uuid,
  status mission_status not null,
  started_holding_at timestamptz
);
create index on missions (lobby_id);

create table supply_drops (
  id uuid primary key,
  lobby_id uuid not null references lobbies (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  powerup_type powerup_type not null,
  collected_by uuid,
  collected_at timestamptz
);
create index on supply_drops (lobby_id);

create table player_powerups (
  id uuid primary key,
  lobby_id uuid not null references lobbies (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  powerup_type powerup_type not null,
  acquired_at timestamptz not null,
  used_at timestamptz
);
create index on player_powerups (lobby_id);

-- ───────── after the round ─────────

-- Kept apart from lobbies, which are deleted after 24 idle hours, so opted-in replays survive.
create table replay_sessions (
  lobby_id uuid not null,
  round integer not null,
  config jsonb not null,
  players jsonb not null, -- [{id, nickname, initialRole}]
  started_at timestamptz not null,
  ended_at timestamptz,
  winner player_role,
  primary key (lobby_id, round)
);

create table replay_samples (
  id bigint generated always as identity primary key,
  lobby_id uuid not null,
  round integer not null,
  user_id uuid not null references profiles (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  role player_role not null,
  event_type text,
  radius_m real,
  recorded_at timestamptz not null,
  -- null = the player opted in to saved replays; otherwise gone 24 hours after the round.
  expires_at timestamptz,
  foreign key (lobby_id, round) references replay_sessions (lobby_id, round) on delete cascade
);
create index on replay_samples (lobby_id, round, recorded_at);
create index on replay_samples (user_id);
create index on replay_samples (expires_at) where expires_at is not null;

create table community_stats (
  id boolean primary key default true check (id), -- a single row, by construction
  total_distance_m double precision not null default 0,
  updated_at timestamptz not null default now()
);
insert into community_stats default values;

create table news_items (
  id uuid primary key default gen_random_uuid(),
  title_he text not null,
  title_en text not null,
  body_he text not null,
  body_en text not null,
  published_at timestamptz not null default now()
);

-- ───────── row level security ─────────

-- SECURITY DEFINER so policies on lobby_players can ask about lobby_players without recursing.
create function my_role(p_lobby uuid) returns player_role
language sql stable security definer set search_path = public as
$$ select role from lobby_players where lobby_id = p_lobby and user_id = auth.uid() $$;

create function is_member(p_lobby uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from lobby_players where lobby_id = p_lobby and user_id = auth.uid()) $$;

create function was_in_replay(p_lobby uuid, p_round integer) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from replay_sessions s, jsonb_array_elements(s.players) p
     where s.lobby_id = p_lobby and s.round = p_round and s.ended_at is not null and p ->> 'id' = auth.uid()::text) $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'host_presets', 'lobbies', 'lobby_state', 'lobby_players', 'player_locations',
    'forbidden_zones', 'reveal_clues', 'footprints', 'missions', 'supply_drops', 'player_powerups', 'replay_sessions',
    'replay_samples', 'community_stats', 'news_items']
  loop
    execute format('alter table %I enable row level security', t);
    -- Start from nothing: no client may write any table, and reads are granted column by column below.
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

grant select on profiles, host_presets, lobbies, player_locations, forbidden_zones, missions, player_powerups,
  replay_sessions, replay_samples to authenticated;
grant select on community_stats, news_items to anon, authenticated;
-- Columns that would give the other team an edge are not readable at all: stamina, ward and freeze state,
-- whose circle it is, which footprints are fake, and what is inside a crate.
grant select (id, lobby_id, user_id, nickname, role, is_caught, caught_at, caught_by, joined_at) on lobby_players to authenticated;
grant select (id, lobby_id, offset_lat, offset_lng, radius_m, created_at, expires_at) on reveal_clues to authenticated;
grant select (id, lobby_id, lat, lng, heading, created_at, expires_at) on footprints to authenticated;
grant select (id, lobby_id, lat, lng, collected_at) on supply_drops to authenticated;

create policy "own profile" on profiles for select to authenticated using (id = auth.uid());
create policy "own presets" on host_presets for select to authenticated using (user_id = auth.uid());
create policy "members" on lobbies for select to authenticated using (is_member(id));
create policy "members" on lobby_players for select to authenticated using (is_member(lobby_id));
create policy "members" on forbidden_zones for select to authenticated using (is_member(lobby_id));
create policy "members" on missions for select to authenticated using (is_member(lobby_id));
create policy "members" on supply_drops for select to authenticated using (is_member(lobby_id));
create policy "own position, or allowed by the rules" on player_locations for select to authenticated
  using (user_id = auth.uid() or auth.uid() = any (visible_to));
create policy "seekers only" on reveal_clues for select to authenticated using (my_role(lobby_id) = 'seeker');
create policy "seekers only" on footprints for select to authenticated using (my_role(lobby_id) = 'seeker');
create policy "own items" on player_powerups for select to authenticated using (user_id = auth.uid());
create policy "participants, after the round" on replay_sessions for select to authenticated using (was_in_replay(lobby_id, round));
create policy "participants, after the round" on replay_samples for select to authenticated
  using (was_in_replay(lobby_id, round) and (expires_at is null or expires_at > now()));
create policy "public" on community_stats for select to anon, authenticated using (true);
create policy "public" on news_items for select to anon, authenticated using (published_at <= now());

-- ───────── server functions (service role only) ─────────

-- Compare-and-swap: returns false if someone else committed first, and the API retries on fresh state.
-- p_expected = 0 creates the lobby.
create function commit_lobby(p_expected bigint, p_state jsonb, p jsonb, p_notify boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p_state ->> 'id')::uuid;
  v_round integer := (p_state ->> 'round')::integer;
begin
  if p_expected = 0 then
    insert into lobbies select * from jsonb_populate_record(null::lobbies, p -> 'lobby');
    insert into lobby_state values (v_id, 1, p_state);
  else
    update lobby_state set state = p_state, version = version + 1 where lobby_id = v_id and version = p_expected;
    if not found then return false; end if;
    update lobbies l set
      host_id = r.host_id, status = r.status, round = r.round, center_lat = r.center_lat, center_lng = r.center_lng,
      radius_m = r.radius_m, shrinking_enabled = r.shrinking_enabled, shrink_interval_s = r.shrink_interval_s,
      head_start_s = r.head_start_s, duration_s = r.duration_s, missions_enabled = r.missions_enabled,
      powerups_enabled = r.powerups_enabled, max_players = r.max_players, freeze_range_m = r.freeze_range_m,
      preset_name = r.preset_name, started_at = r.started_at, ends_at = r.ends_at, last_active_at = r.last_active_at
    from jsonb_populate_record(null::lobbies, p -> 'lobby') r where l.id = v_id;
  end if;

  delete from lobby_players where lobby_id = v_id
    and user_id not in (select (x ->> 'user_id')::uuid from jsonb_array_elements(p -> 'players') x);
  insert into lobby_players (lobby_id, user_id, nickname, role, is_caught, caught_at, caught_by, frozen_until, ward_active, stamina, is_running, joined_at)
    select v_id, r.user_id, r.nickname, r.role, r.is_caught, r.caught_at, r.caught_by, r.frozen_until, r.ward_active, r.stamina, r.is_running, r.joined_at
    from jsonb_populate_recordset(null::lobby_players, p -> 'players') r
  on conflict (lobby_id, user_id) do update set
    nickname = excluded.nickname, role = excluded.role, is_caught = excluded.is_caught, caught_at = excluded.caught_at,
    caught_by = excluded.caught_by, frozen_until = excluded.frozen_until, ward_active = excluded.ward_active,
    stamina = excluded.stamina, is_running = excluded.is_running
  where (lobby_players.nickname, lobby_players.role, lobby_players.is_caught, lobby_players.frozen_until, lobby_players.ward_active, lobby_players.stamina, lobby_players.is_running)
    is distinct from (excluded.nickname, excluded.role, excluded.is_caught, excluded.frozen_until, excluded.ward_active, excluded.stamina, excluded.is_running);

  delete from player_locations where lobby_id = v_id
    and user_id not in (select (x ->> 'user_id')::uuid from jsonb_array_elements(p -> 'locations') x);
  insert into player_locations
    select v_id, r.user_id, r.lat, r.lng, r.accuracy, r.speed_mps, r.visible_to, r.updated_at
    from jsonb_populate_recordset(null::player_locations, p -> 'locations') r
  on conflict (lobby_id, user_id) do update set
    lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, speed_mps = excluded.speed_mps,
    visible_to = excluded.visible_to, updated_at = excluded.updated_at
  where (player_locations.updated_at, player_locations.visible_to) is distinct from (excluded.updated_at, excluded.visible_to);

  -- Zones only change during setup.
  if p_expected = 0 or p_state ->> 'status' = 'setup' then
    delete from forbidden_zones where lobby_id = v_id;
    insert into forbidden_zones (lobby_id, label, polygon_geojson, center_lat, center_lng, radius_m)
      select v_id, r.label, r.polygon_geojson, r.center_lat, r.center_lng, r.radius_m
      from jsonb_populate_recordset(null::forbidden_zones, p -> 'zones') r;
  end if;

  delete from reveal_clues where lobby_id = v_id and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p -> 'reveals') x);
  insert into reveal_clues select * from jsonb_populate_recordset(null::reveal_clues, p -> 'reveals') on conflict (id) do nothing;

  delete from footprints where lobby_id = v_id and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p -> 'footprints') x);
  insert into footprints select * from jsonb_populate_recordset(null::footprints, p -> 'footprints') on conflict (id) do nothing;

  delete from missions where lobby_id = v_id and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p -> 'missions') x);
  insert into missions select * from jsonb_populate_recordset(null::missions, p -> 'missions')
  on conflict (id) do update set status = excluded.status, current_holder_id = excluded.current_holder_id, started_holding_at = excluded.started_holding_at
  where (missions.status, missions.current_holder_id, missions.started_holding_at)
    is distinct from (excluded.status, excluded.current_holder_id, excluded.started_holding_at);

  delete from supply_drops where lobby_id = v_id and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p -> 'drops') x);
  insert into supply_drops select * from jsonb_populate_recordset(null::supply_drops, p -> 'drops') on conflict (id) do nothing;

  delete from player_powerups where lobby_id = v_id and id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p -> 'powerups') x);
  insert into player_powerups select * from jsonb_populate_recordset(null::player_powerups, p -> 'powerups')
  on conflict (id) do update set used_at = excluded.used_at where player_powerups.used_at is distinct from excluded.used_at;

  if p -> 'session' is not null and p -> 'session' <> 'null'::jsonb then
    insert into replay_sessions select * from jsonb_populate_record(null::replay_sessions, p -> 'session')
    on conflict (lobby_id, round) do update set ended_at = excluded.ended_at, winner = excluded.winner
    where replay_sessions.ended_at is distinct from excluded.ended_at;
    insert into replay_samples (lobby_id, round, user_id, lat, lng, role, event_type, radius_m, recorded_at, expires_at)
      select v_id, v_round, r.user_id, r.lat, r.lng, r.role, r.event_type, r.radius_m, r.recorded_at,
        case when pr.opt_in_replays then null else now() + interval '24 hours' end
      from jsonb_populate_recordset(null::replay_samples, p -> 'samples') r join profiles pr on pr.id = r.user_id;
  end if;

  -- A nudge to refetch. It carries no game data: each client then asks the API for its own filtered view.
  if p_notify then
    begin
      perform realtime.send(jsonb_build_object('v', p_expected + 1), 'changed', 'lobby:' || v_id, true);
    exception when others then
      raise warning 'realtime.send failed: %', sqlerrm;
    end;
  end if;
  return true;
end $$;

-- Personal and community totals, each only for players who switched them on.
create function apply_round_stats(p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles pr set
    total_games = pr.total_games + 1,
    total_distance_m = pr.total_distance_m + r.distance_m,
    estimated_steps = round((pr.total_distance_m + r.distance_m) / 0.75),
    time_hider_s = pr.time_hider_s + r.time_hider_s, time_seeker_s = pr.time_seeker_s + r.time_seeker_s,
    catches_count = pr.catches_count + r.catches, missions_completed = pr.missions_completed + r.missions,
    powerups_used = pr.powerups_used + r.powerups_used
  from jsonb_to_recordset(p_rows) as r (user_id uuid, distance_m double precision, time_hider_s integer, time_seeker_s integer, catches integer, missions integer, powerups_used integer)
  where pr.id = r.user_id and pr.opt_in_stats;

  -- One row. Supabase refuses an UPDATE without a WHERE.
  update community_stats set updated_at = now(), total_distance_m = total_distance_m + coalesce((
    select sum(r.distance_m) from jsonb_to_recordset(p_rows) as r (user_id uuid, distance_m double precision)
    join profiles pr on pr.id = r.user_id and pr.opt_in_community_distance), 0) where true;
end $$;

-- "Erase my route for everyone". Without a round, erases every route the player ever left.
create function erase_routes(p_user uuid, p_lobby uuid default null, p_round integer default null) returns void
language sql security definer set search_path = public as $$
  delete from replay_samples where user_id = p_user
    and (p_lobby is null or lobby_id = p_lobby) and (p_round is null or round = p_round);
$$;

create function delete_player(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update replay_sessions s set players = coalesce((
    select jsonb_agg(p) from jsonb_array_elements(s.players) p where p ->> 'id' <> p_user::text), '[]')
  where s.players @> jsonb_build_array(jsonb_build_object('id', p_user));
  delete from reveal_clues where target_user_id = p_user;
  delete from footprints where user_id = p_user;
  delete from profiles where id = p_user; -- cascades to memberships, locations, items, presets and replay samples
end $$;

-- One JSON document instead of thousands of rows, so the API's row limit never truncates a replay.
create function get_replay(p_user uuid, p_lobby uuid, p_round integer) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(s) || jsonb_build_object('samples', coalesce((
    select jsonb_agg(jsonb_build_object('userId', r.user_id, 'lat', r.lat, 'lng', r.lng, 'role', r.role, 'event', r.event_type,
      'radiusM', r.radius_m, 'at', floor(extract(epoch from r.recorded_at) * 1000)) order by r.recorded_at, r.id)
    from replay_samples r where r.lobby_id = s.lobby_id and r.round = s.round and (r.expires_at is null or r.expires_at > now())), '[]'))
  from replay_sessions s
  where s.lobby_id = p_lobby and s.round = p_round and s.ended_at is not null
    and s.players @> jsonb_build_array(jsonb_build_object('id', p_user));
$$;

create function export_player(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(p) from profiles p where p.id = p_user),
    'presets', (select coalesce(jsonb_agg(to_jsonb(h)), '[]') from host_presets h where h.user_id = p_user),
    'activeLobbies', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from lobby_players l where l.user_id = p_user),
    'currentLocation', (select coalesce(jsonb_agg(to_jsonb(l) - 'visible_to'), '[]') from player_locations l where l.user_id = p_user),
    'powerups', (select coalesce(jsonb_agg(to_jsonb(u)), '[]') from player_powerups u where u.user_id = p_user),
    'replaySamples', (select coalesce(jsonb_agg(to_jsonb(r) order by r.recorded_at), '[]') from replay_samples r where r.user_id = p_user));
$$;

-- Temporary data goes after 24 hours without activity. Called by /api/cron/cleanup, and by pg_cron if enabled.
create function cleanup_expired() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_lobbies integer; v_samples integer; v_sessions integer;
begin
  delete from lobbies where last_active_at < now() - interval '24 hours';
  get diagnostics v_lobbies = row_count;
  delete from replay_samples where expires_at < now();
  get diagnostics v_samples = row_count;
  delete from replay_sessions s where s.started_at < now() - interval '24 hours'
    and not exists (select 1 from replay_samples r where r.lobby_id = s.lobby_id and r.round = s.round);
  get diagnostics v_sessions = row_count;
  return jsonb_build_object('lobbies', v_lobbies, 'samples', v_samples, 'sessions', v_sessions);
end $$;

do $$
declare f text;
begin
  foreach f in array array['commit_lobby(bigint, jsonb, jsonb, boolean)', 'apply_round_stats(jsonb)',
    'erase_routes(uuid, uuid, integer)', 'get_replay(uuid, uuid, integer)', 'export_player(uuid)', 'delete_player(uuid)', 'cleanup_expired()']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ───────── realtime ─────────

-- Private channel "lobby:<id>": members may listen and track presence, nothing else. Only the server broadcasts.
create policy "tagmap members listen" on realtime.messages for select to authenticated
  using (realtime.topic() like 'lobby:%' and public.is_member(nullif(split_part(realtime.topic(), ':', 2), '')::uuid));
create policy "tagmap members presence" on realtime.messages for insert to authenticated
  with check (extension = 'presence' and realtime.topic() like 'lobby:%'
    and public.is_member(nullif(split_part(realtime.topic(), ':', 2), '')::uuid));

-- ───────── hourly cleanup, where pg_cron is available ─────────

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tagmap-cleanup', '17 * * * *', 'select public.cleanup_expired()');
  end if;
exception when others then
  raise notice 'pg_cron not enabled; call /api/cron/cleanup on a schedule instead (%).', sqlerrm;
end $$;

insert into news_items (title_he, title_en, body_he, body_en) values
  ('ברוכים הבאים ל-TagMap', 'Welcome to TagMap',
   'מחבואים אמיתיים, על מפה חיה. לפני המשחק הראשון כדאי לעבור על המדריך, ולנסות סיבוב מול בוטים.',
   'Real-life hide and seek on a live map. Before your first game, take the tutorial and try a round against the bots.');
