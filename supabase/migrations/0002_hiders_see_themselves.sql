-- Hiders learn nothing about where others are, also when a client reads the tables directly instead of using the API.
-- Safe to run again: every build does.

-- Who holds a mission, and that someone does, gives away where that player stands.
revoke select on missions from authenticated;
grant select (id, lobby_id, center_lat, center_lng, radius_m, deadline_at, hold_duration_s) on missions to authenticated;

-- `visible_to` on your own row would tell you who is watching.
revoke select on player_locations from authenticated;
grant select (lobby_id, user_id, lat, lng, accuracy, speed_mps, updated_at) on player_locations to authenticated;
