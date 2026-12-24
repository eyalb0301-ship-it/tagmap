import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { destination, GONE_AFTER_MS } from '@/engine';
import { MemoryStore } from '@/server/memoryStore';
import { createLobby, joinLobby, perform, sync } from '@/server/service';

const C = { lat: 32.1, lng: 34.8 };
let store: MemoryStore;
let id: string;
const fix = (deg: number) => ({ ...destination(C, deg, 60), accuracy: 5, speed: 0, at: Date.now() });
const types = async (who: string, hidden = false) => (await sync(store, id, who, null, hidden)).events.map((e) => e.type).filter((x) => /gone|back/.test(x));
/** Time passes with these players' games open. */
const pass = async (s: number, ...open: string[]) => {
  for (let i = 0; i < s; i += 3) {
    vi.advanceTimersByTime(3000);
    for (const p of open) await sync(store, id, p, null);
  }
};
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T18:00:00Z'));
  store = new MemoryStore();
  for (const u of ['s1', 's2', 'h1', 'h2']) await store.updateProfile(u, { nickname: u.toUpperCase(), ageVerified: true });
  const v = await createLobby(store, 's1', { center: C, role: 'seeker' });
  id = v.id;
  for (const u of ['s2', 'h1', 'h2']) await joinLobby(store, u, v.code);
  await perform(store, id, 's1', { type: 'set_role', userId: 's2', role: 'seeker' });
  await perform(store, id, 's1', { type: 'configure', config: { ...v.config, headStartS: 30 } });
  await perform(store, id, 's1', { type: 'start' });
  for (const [i, u] of ['s1', 's2', 'h1', 'h2'].entries()) await sync(store, id, u, fix(i * 90));
  await pass(33, 's1', 's2', 'h1', 'h2');
});
afterEach(() => void vi.useRealTimers());

test('seekers hear once that a hider went silent, and once that they are back', async () => {
  await pass(60, 's1', 's2', 'h1', 'h2');
  expect(await types('s1')).toEqual([]);
  await pass(GONE_AFTER_MS / 1000 - 3, 's1', 's2', 'h2');
  expect(await types('s1')).toEqual([]);
  await pass(30, 's1', 's2', 'h2');
  expect(await types('s1')).toEqual(['hider_gone']);
  const e = (await sync(store, id, 's2', null)).events.find((x) => x.type === 'hider_gone')!;
  expect(e.data).toEqual({ userId: 'h1', name: 'H1' });
  // Other hiders learn nothing, and the one who was gone is told that it was noticed.
  expect(await types('h2')).toEqual([]);
  expect(await types('h1')).toEqual(['was_gone']);
  expect(await types('s1')).toEqual(['hider_gone', 'hider_back']);
});

test('a page behind a dark screen that still reports counts as gone, and flapping is not repeated within a minute', async () => {
  for (let i = 0; i < 4; i++) {
    await pass(6, 's1', 's2', 'h2');
    await sync(store, id, 'h1', null, true);
  }
  expect(await types('s1')).toEqual(['hider_gone']);
  await sync(store, id, 'h1', null);
  await pass(21, 's1', 's2', 'h2');
  expect(await types('s1')).toEqual(['hider_gone', 'hider_back']);
  await pass(30, 's1', 's2', 'h2');
  expect(await types('s1')).toEqual(['hider_gone', 'hider_back', 'hider_gone']);
});

test('silent seekers and caught players raise no alert', async () => {
  await pass(30, 's1', 'h1', 'h2');
  expect(await types('s1')).toEqual([]);
  expect(await types('h1')).toEqual([]);
});
