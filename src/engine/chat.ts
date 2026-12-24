/** The lobby's chat. Lives inside the game state, so it travels, syncs and expires together with the game. */
import type { ChatNote, GameState, Player } from './types';

export const CHAT_KEEP = 60;
export const CHAT_MAX = 200;
export const QUICK = ['coming', 'careful', 'spotted', 'wait', 'where'] as const;

const GAP_MS = 800;
const BURST = 5;
const BURST_MS = 10_000;

/** One line of plain text. Control, invisible and text-direction characters go, so nobody can send a blank or garble the list. */
export const cleanChat = (text: string) =>
  text.replace(/[\p{Cc}\s]+/gu, ' ').replace(/[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim();

/** Milliseconds until someone who wrote at `times` (oldest first) may write again. The same rule runs on the phone and on the server. */
export function chatWait(times: number[], now: number): number {
  const last = times.at(-1);
  if (last === undefined) return 0;
  const nth = times.at(-BURST);
  return Math.max(0, last + GAP_MS - now, nth === undefined ? 0 : nth + BURST_MS - now);
}

export const chatTimes = (chat: readonly ChatNote[], userId: string) => chat.filter((m) => m.kind !== 'system' && m.userId === userId).map((m) => m.at);

type Body = ChatNote extends infer N ? (N extends ChatNote ? Omit<N, 'id' | 'at'> : never) : never;

export function post(s: GameState, at: number, body: Body) {
  s.chatSeq = (s.chatSeq ?? 0) + 1;
  s.chat = [...(s.chat ?? []), { id: s.chatSeq, at, ...body } as ChatNote].slice(-CHAT_KEEP);
}

/** What happened in the game, for real lobbies only: bots do not read. */
export function announce(s: GameState, at: number, what: Omit<Extract<ChatNote, { kind: 'system' }>, 'id' | 'at' | 'kind'>) {
  if (s.mode === 'live') post(s, at, { kind: 'system', ...what });
}

export const author = (p: Player) => ({ userId: p.id, name: p.nickname, role: p.role });

/** Account deletion: the person's messages go, and their name goes from the notices. */
export function forgetChat(s: GameState, userId: string, name?: string) {
  s.chat = (s.chat ?? [])
    .filter((m) => m.kind === 'system' || m.userId !== userId)
    .map((m) => (m.kind !== 'system' || !name ? m : { ...m, ...(m.name === name ? { name: '—' } : {}), ...(m.target === name ? { target: '—' } : {}) }));
}
