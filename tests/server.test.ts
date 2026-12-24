import { beforeEach, expect, test } from 'vitest';
import { configIssue, configSchema, destination, LIMITS, villageConfig, type PlayerView } from '@/engine';
import { ageOn, minAgeFor } from '@/lib/age';
import { MemoryStore } from '@/server/memoryStore';
import { createLobby, deleteAccount, joinLobby, perform, sync } from '@/server/service';

let store: MemoryStore;
const C = { lat: 32.1, lng: 34.8 };
const fix = (deg: number, m: number) => ({ ...destination(C, deg, m), accuracy: 5, speed: 1, at: Date.now() });
const user = async (id: string) => {
  await store.updateProfile(id, { nickname: `N-${id}`, ageVerified: true });
  return id;
};
let v: PlayerView;
beforeEach(async () => {
  store = new MemoryStore();
  v = await createLobby(store, await user('a'), { center: C });
  for (const id of ['b', 'c', 'd']) await joinLobby(store, await user(id), v.code);
});

test('age check: exact birthdays, impossible dates, country rules', () => {
  const today = new Date(2026, 11, 24);
  expect(ageOn('2013-12-24', today)).toBe(13);
  expect(ageOn('2013-12-25', today)).toBe(12);
  expect(ageOn('2013-02-30', today)).toBeNull();
  expect(ageOn('2030-01-01', today)).toBeNull();
  expect([minAgeFor('IL'), minAgeFor('DE'), minAgeFor('IN')]).toEqual([13, 16, 18]);
});

test('no game without the age check; bad codes and strangers are refused', async () => {
  await expect(createLobby(store, 'kid')).rejects.toThrow('age_required');
  await user('e');
  await expect(joinLobby(store, 'e', 'ZZZZZZ')).rejects.toThrow('bad_code');
  await expect(sync(store, v.id, 'e', null)).rejects.toThrow('not_member');
  await expect(perform(store, v.id, 'b', { type: 'start' })).rejects.toThrow('not_host');
});

test('positions are ignored before the round and simultaneous updates are not lost', async () => {
  await sync(store, v.id, 'a', fix(0, 10));
  expect((await store.load(v.id))!.state.locations).toEqual({});
  await perform(store, v.id, 'a', { type: 'start' });
  await Promise.all(['a', 'b', 'c', 'd'].map((id, i) => sync(store, v.id, id, fix(i * 90, 50))));
  expect(Object.keys((await store.load(v.id))!.state.locations).sort()).toEqual(['a', 'b', 'c', 'd']);
});

test('the pause after a far-off catch survives the refused request', async () => {
  await perform(store, v.id, 'a', { type: 'start' });
  const { state, version } = (await store.load(v.id))!;
  state.huntStartsAt = Date.now() - 1;
  await store.commit(state, version);
  const seeker = state.players.find((p) => p.role === 'seeker')!.id;
  const hider = state.players.find((p) => p.role === 'hider')!.id;
  await sync(store, v.id, seeker, fix(0, 190));
  await sync(store, v.id, hider, fix(180, 190));
  await expect(perform(store, v.id, seeker, { type: 'catch', targetId: hider })).rejects.toThrow('too_far');
  await expect(perform(store, v.id, seeker, { type: 'catch', targetId: hider })).rejects.toThrow('cooldown');
});

test('statistics follow consent; leaving early keeps you in the replay; deletion wipes everything', async () => {
  await store.updateProfile('a', { optInStats: true, optInCommunity: true });
  await perform(store, v.id, 'a', { type: 'start' });
  await sync(store, v.id, 'a', fix(0, 10));
  await sync(store, v.id, 'c', fix(0, 20));
  await perform(store, v.id, 'c', { type: 'leave' });
  await perform(store, v.id, 'a', { type: 'end' });
  expect((await store.getProfile('a')).totalGames).toBe(1);
  expect((await store.getProfile('d')).totalGames).toBe(0);
  expect(await store.listReplays('c')).toHaveLength(1);
  const r = (await store.getReplay('c', v.id, 1))!;
  expect(r.samples.some((s) => s.userId === 'a')).toBe(true);

  await deleteAccount(store, 'a');
  expect(JSON.stringify(await store.getReplay('c', v.id, 1))).not.toContain('N-a');
  const state = (await store.load(v.id))!.state;
  expect(JSON.stringify(state)).not.toContain('N-a');
  expect(state.hostId).not.toBe('a');
});

test('a host in Ganei Tal gets the whole village; elsewhere it is a circle', async () => {
  await user('host');
  const here = await createLobby(store, 'host', { center: { lat: 31.789, lng: 34.792 } });
  expect(here.config.outline?.length).toBeGreaterThan(30);
  expect(configSchema.parse(here.config).outline).toEqual(here.config.outline);
  expect((await createLobby(store, 'host')).config.outline).toBeDefined();
  expect((await createLobby(store, 'host', { center: { lat: 32.1, lng: 34.8 } })).config.outline).toBeUndefined();
});

test('a game starts with exactly the settings the host chose', async () => {
  const config = { ...villageConfig(), presetName: 'custom', durationS: 50 * 60, headStartS: 90, missionsEnabled: false, maxPlayers: 4, freezeRangeM: 35 };
  const g = await createLobby(store, await user('host'), { config, role: 'seeker' });
  expect(g.config).toEqual(config);
  expect(g.players[0].role).toBe('seeker');
  // The host already seeks, so the first friend hides.
  await joinLobby(store, await user('f1'), g.code);
  const r = (await perform(store, g.id, 'host', { type: 'start' }))!;
  expect(r.players.map((p) => p.role)).toEqual(['seeker', 'hider']);
  // The head start comes on top of the round length.
  expect([r.huntStartsAt! - r.startedAt!, r.endsAt! - r.huntStartsAt!]).toEqual([90_000, 3_000_000]);
});

test('settings that cannot work are refused', () => {
  const c = villageConfig();
  expect(configIssue(c)).toBeNull();
  expect(configIssue({ ...c, durationS: LIMITS.durationS[1] + 1 })).toBe('invalid');
  expect(configIssue({ ...c, headStartS: 5 })).toBe('invalid');
  expect(configIssue({ ...c, shrinkingEnabled: true, shrinkIntervalS: 900, durationS: 600 })).toBe('shrink_late');
  expect(configIssue({ ...c, shrinkingEnabled: false, shrinkIntervalS: 900, durationS: 600 })).toBeNull();
});
