import { beforeEach, expect, test } from 'vitest';
import { actionSchema, CHAT_KEEP, chatWait, cleanChat, fromDelta, haveOf, toDelta, type ChatNote, type PlayerView } from '@/engine';
import { MemoryStore } from '@/server/memoryStore';
import { createLobby, deleteAccount, joinLobby, perform, sync } from '@/server/service';

let store: MemoryStore;
let id: string;
beforeEach(async () => {
  store = new MemoryStore();
  for (const u of ['a', 'b', 'x']) await store.updateProfile(u, { nickname: `N-${u}`, ageVerified: true });
  const v = await createLobby(store, 'a', { center: { lat: 32.1, lng: 34.8 } });
  id = v.id;
  await joinLobby(store, 'b', v.code);
});
const say = (u: string, text: string) => perform(store, id, u, { type: 'chat', text });
const chat = async (u: string) => (await sync(store, id, u, null)).chat;
/** Moves everything said so far into the past. */
const later = async () => {
  const { state, version } = (await store.load(id))!;
  state.chat = state.chat!.map((m) => ({ ...m, at: m.at - 60_000 }));
  await store.commit(state, version);
};
const brief = (m: ChatNote) => (m.kind === 'system' ? m.what : m.kind === 'quick' ? m.quick : m.text);

test('messages reach everyone in order; strangers are kept out', async () => {
  await say('a', '  שלום   לכולם ');
  await perform(store, id, 'b', { type: 'chat_quick', quick: 'where' });
  expect((await chat('b')).map(brief)).toEqual(['joined', 'שלום לכולם', 'where']);
  expect(await chat('a')).toEqual(await chat('b'));
  await expect(say('x', 'hi')).rejects.toThrow('not_member');
});

test('blank, invisible, too long and unknown messages are refused', async () => {
  for (const t of ['', '   ', '\n\t', '\u200b\u202e\u2066', '\u200f \u200e']) await expect(say('a', t)).rejects.toThrow('chat_empty');
  expect(cleanChat('a\u202eb\nc')).toBe('ab c');
  expect(cleanChat('👨‍👩‍👧')).toBe('👨‍👩‍👧');
  expect(actionSchema.safeParse({ type: 'chat', text: 'x'.repeat(200) }).success).toBe(true);
  expect(actionSchema.safeParse({ type: 'chat', text: 'x'.repeat(201) }).success).toBe(false);
  expect(actionSchema.safeParse({ type: 'chat_quick', quick: '<b>' }).success).toBe(false);
});

test('spam is stopped on the server, for the spammer only', async () => {
  await say('a', '1');
  await expect(say('a', '2')).rejects.toThrow('chat_fast');
  await say('b', 'fine');
  expect(chatWait([0, 1000, 2000, 3000, 4000], 5000)).toBe(5000);
  expect(chatWait([0, 1000, 2000, 3000, 4000], 10_000)).toBe(0);
  expect((await chat('a')).map(brief)).toEqual(['joined', '1', 'fine']);
});

test('history is capped, and small answers rebuild it exactly', async () => {
  const d = toDelta(await sync(store, id, 'b', null));
  let held = { view: fromDelta(d, null)!, key: d.key, sig: d.sig };
  for (let i = 0; i < CHAT_KEEP + 5; i++) {
    await later();
    await say('a', `m${i}`);
    if (i % 7) continue;
    const now = toDelta(await sync(store, id, 'b', null), haveOf(held));
    expect(now.partial).toBe(true);
    expect(now.chat?.length ?? 0).toBeLessThanOrEqual(7);
    held = { view: fromDelta(now, held)!, key: now.key, sig: now.sig };
  }
  const quiet = toDelta(await sync(store, id, 'b', null), haveOf(held));
  held = { view: fromDelta(quiet, held)!, key: quiet.key, sig: quiet.sig };
  expect(held.view.chat).toHaveLength(CHAT_KEEP);
  expect(held.view.chat.map(brief)).toEqual((await chat('b')).map(brief));
  // Nothing new: the very same list, so nothing draws again.
  const same: PlayerView = fromDelta(toDelta(await sync(store, id, 'b', null), haveOf(held)), held)!;
  expect(same.chat).toBe(held.view.chat);
});

test('the round is announced, the chat outlives a rematch, and deletion removes what a person said', async () => {
  await say('b', 'secret');
  await perform(store, id, 'a', { type: 'start' });
  await perform(store, id, 'a', { type: 'end' });
  await perform(store, id, 'a', { type: 'rematch' });
  expect((await chat('a')).map(brief)).toEqual(['joined', 'secret', 'started', 'ended']);
  expect(JSON.stringify(await store.exportPlayer('b'))).toContain('secret');

  const d = toDelta(await sync(store, id, 'a', null));
  const held = { view: fromDelta(d, null)!, key: d.key, sig: d.sig };
  await deleteAccount(store, 'b');
  const after = toDelta(await sync(store, id, 'a', null), haveOf(held));
  // Everything is sent afresh, so the deleted message also goes from the phones that already had it.
  expect(after.partial).toBeUndefined();
  expect(after.chat!.map(brief)).toEqual(['joined', 'started', 'ended', 'left']);
  expect(JSON.stringify((await store.load(id))!.state)).not.toMatch(/secret|N-b/);
});

test('a game that began before there was a chat still works', async () => {
  const { state, version } = (await store.load(id))!;
  delete state.chat;
  delete state.chatSeq;
  await store.commit(state, version);
  expect(await chat('a')).toEqual([]);
  await say('a', 'hello');
  expect((await chat('b')).map(brief)).toEqual(['hello']);
});
