import {
  act, addPlayer, createGame, defaultConfig, drawSeekers, forgetPlayer, GameError, GANEI_TAL, getPlayer, joinCode, liveCtx, markSeen, noteGone, pointInPolygon, reportPosition, tick, viewFor, villageConfig,
  type Ctx, type GameAction, type GameConfig, type GameState, type LatLng, type PlayerView, type PositionFix, type Role,
} from '@/engine';
import { ApiError } from './http';
import type { Store } from './store';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What other players must hear about right away, rather than on their next poll. */
const pulse = (s: GameState) => [s.status, s.round, s.nextEventId, s.chatSeq, s.hostId, s.players.map((p) => p.id + p.role).join(), JSON.stringify(s.config)].join('|');

/** Load → advance the clock → apply → compare-and-swap, retried if another player got in first. */
async function mutate(store: Store, id: string, fn: (s: GameState, ctx: Ctx) => boolean | void): Promise<GameState> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const loaded = await store.load(id);
    if (!loaded) throw new ApiError(404, 'lobby_gone');
    const { state, version } = loaded;
    const before = pulse(state);
    const wasEnded = state.status === 'ended';
    const ctx = liveCtx();
    let refused: GameError | null = null;
    try {
      tick(state, ctx);
      if (fn(state, ctx) === false && pulse(state) === before) return state; // nothing worth writing
      if (state.status !== 'ended') tick(state, ctx);
    } catch (e) {
      // A refused action can still leave a mark (the pause after a far-off catch), so it is committed too.
      if (!(e instanceof GameError)) throw e;
      refused = e;
    }
    if (await store.commit(state, version, pulse(state) !== before)) {
      if (!wasEnded && state.status === 'ended') await store.applyStats(statRows(state));
      if (refused) throw refused;
      return state;
    }
    await sleep(8 + Math.random() * 25 * (attempt + 1));
  }
  throw new ApiError(503, 'busy');
}

const statRows = (s: GameState) =>
  s.players.map((p) => ({
    user_id: p.id, distance_m: p.stats.distanceM, time_hider_s: Math.round(p.stats.timeHiderS), time_seeker_s: Math.round(p.stats.timeSeekerS),
    catches: p.stats.catches, missions: p.stats.missions, powerups_used: p.stats.powerupsUsed,
  }));

async function requireReady(store: Store, userId: string) {
  const p = await store.getProfile(userId);
  if (!p.ageVerified) throw new ApiError(403, 'age_required');
  if (!p.nickname) throw new ApiError(403, 'nickname_required');
  return p;
}

/** Hosts in Ganei Tal, or who did not share where they are, get the whole village. Elsewhere it is a circle around the host. */
const lobbyConfig = (center?: LatLng) =>
  center && !pointInPolygon(center, GANEI_TAL.outline) ? defaultConfig(center) : villageConfig();

export interface NewLobby {
  /** Where to put the area when the host did not choose one. */
  center?: LatLng;
  config?: GameConfig;
  /** The side the host starts on. */
  role?: Role;
}

export async function createLobby(store: Store, userId: string, { center, config, role }: NewLobby = {}): Promise<PlayerView> {
  const p = await requireReady(store, userId);
  for (let i = 0; i < 6; i++) {
    const ctx = liveCtx();
    const state = createGame({ code: joinCode(), host: { id: p.id, nickname: p.nickname, role }, config: config ?? lobbyConfig(center) }, ctx);
    if (await store.commit(state, 0, false)) return viewFor(state, userId, ctx.now);
  }
  throw new ApiError(503, 'busy');
}

export async function joinLobby(store: Store, userId: string, code: string): Promise<PlayerView> {
  const p = await requireReady(store, userId);
  const id = await store.findByCode(code);
  if (!id) throw new ApiError(404, 'bad_code');
  const state = await mutate(store, id, (s, ctx) => void addPlayer(s, { id: p.id, nickname: p.nickname }, ctx));
  return viewFor(state, userId, Date.now());
}

/** `hidden`: sent by a page whose screen is off or that is behind another app. */
export async function sync(store: Store, id: string, userId: string, fix: PositionFix | null, hidden = false): Promise<PlayerView> {
  const state = await mutate(store, id, (s, ctx) => {
    const me = getPlayer(s, userId);
    if (!me) throw new GameError('not_member');
    const live = s.status === 'head_start' || s.status === 'active';
    if (live) {
      if (fix) reportPosition(s, userId, fix, ctx);
      markSeen(s, userId, hidden, ctx);
      noteGone(s, ctx);
      return;
    }
    if (s.status === 'ended') return false;
    // Plain polling: write only often enough to keep "online" fresh.
    if (ctx.now - me.lastSeenAt < 10_000) return false;
    markSeen(s, userId, hidden, ctx);
  });
  return viewFor(state, userId, Date.now());
}

export async function perform(store: Store, id: string, userId: string, action: GameAction, fix?: PositionFix): Promise<PlayerView | null> {
  const state = await mutate(store, id, (s, ctx) => {
    // Whether a catch is close enough is judged from where the seeker stands now, not from their last report.
    if (fix && action.type === 'catch' && getPlayer(s, userId)) reportPosition(s, userId, fix, ctx);
    // Only when the round really is about to start: a refused request may still be saved.
    if (action.type === 'start' && s.status === 'setup' && s.hostId === userId) drawSeekers(s, ctx);
    return act(s, userId, action, ctx);
  });
  return action.type === 'leave' ? null : viewFor(state, userId, Date.now());
}

/** Leaves every lobby first, so no live copy of the player outlasts the account. */
export async function deleteAccount(store: Store, userId: string) {
  for (const id of await store.lobbiesOf(userId)) {
    await mutate(store, id, (s, ctx) => forgetPlayer(s, userId, ctx)).catch((e) => {
      if (!(e instanceof GameError || e instanceof ApiError)) throw e;
    });
  }
  await store.deletePlayer(userId);
}
