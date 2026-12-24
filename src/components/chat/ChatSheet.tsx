'use client';

import { ArrowDown, BellOff, BellRing, EyeOff, Search, SendHorizontal } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CHAT_MAX, chatTimes, chatWait, cleanChat, QUICK, type ChatNote, type GameAction } from '@/engine';
import { errorKey, useT, type T } from '@/i18n';
import { buzz } from '@/lib/sound';
import { useSettings } from '@/store/settings';
import { Sheet } from '../ui/Sheet';

interface Props {
  open: boolean;
  onClose: () => void;
  chat: ChatNote[];
  me: string;
  clock: () => number;
  act: (a: GameAction) => Promise<void>;
}

/** Memoised: positions change every second or two, messages rarely. */
export const ChatSheet = memo(function ChatSheet({ open, onClose, chat, me, clock, act }: Props) {
  const { t } = useT();
  const muted = useSettings((s) => s.chatMuted);
  const set = useSettings((s) => s.set);
  // Kept here rather than in the sheet, so closing to glance at the map does not lose a half-written message.
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(id);
  }, [error]);

  const send = async (a: GameAction) => {
    if (busy) return false;
    if (chatWait(chatTimes(chat, me), clock()) > 0) {
      setError('chat_fast');
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      await act(a);
      return true;
    } catch (e) {
      setError((e as { code?: string }).code ?? 'server');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const ready = cleanChat(text) !== '';
  // Keeps the keyboard open: tapping a button must not take the focus from the field.
  const stay = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();

  return (
    <Sheet
      open={open} onClose={onClose} title={t('chat')} note={t('chatNote')} compact
      aside={
        <button
          type="button" aria-label={t('chatMute')} title={t('chatMute')} aria-pressed={muted} onPointerDown={(e) => e.stopPropagation()}
          onClick={() => set({ chatMuted: !muted })} className="-mt-1 grid size-11 shrink-0 place-items-center"
        >
          <span className={`grid size-8 place-items-center rounded-full ${muted ? 'bg-primary text-ink' : 'bg-control text-secondary'}`}>{muted ? <BellOff size={17} /> : <BellRing size={17} />}</span>
        </button>
      }
      footer={
        <>
          <p role="alert" className={error ? 'px-5 pt-2.5 text-[0.875rem] font-medium text-warning' : ''}>{error && t(errorKey(error))}</p>
          <div role="group" aria-label={t('chatQuick')} className="scroll-quiet flex gap-2 overflow-x-auto px-4 pt-2.5">
            {QUICK.map((q) => (
              <button
                key={q} type="button" aria-disabled={busy} onMouseDown={stay}
                onClick={() => { buzz(10); void send({ type: 'chat_quick', quick: q }); }}
                className="min-h-11 shrink-0 rounded-full bg-control px-4 text-[0.9375rem] font-medium whitespace-nowrap active:opacity-70"
              >
                {t(`quick_${q}`)}
              </button>
            ))}
          </div>
          <form
            className="flex items-center gap-2 px-4 pt-2.5"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!ready) return;
              const was = text;
              if (await send({ type: 'chat', text: cleanChat(was) })) setText((now) => (now === was ? '' : now));
            }}
          >
            <span className="relative min-w-0 flex-1">
              <input
                value={text} onChange={(e) => setText(e.target.value)} maxLength={CHAT_MAX} dir="auto" aria-label={t('chatWrite')} placeholder={t('chatWrite')}
                autoComplete="off" enterKeyHint="send" className={`min-h-12 w-full rounded-full border border-hairline bg-control ps-4 text-base placeholder:text-secondary ${text.length > CHAT_MAX - 40 ? 'pe-12' : 'pe-4'}`}
              />
              {text.length > CHAT_MAX - 40 && <span aria-hidden className="num absolute inset-y-0 end-4 grid place-items-center text-[0.8125rem] text-secondary">{CHAT_MAX - text.length}</span>}
            </span>
            <button type="submit" aria-label={t('chatSend')} title={t('chatSend')} onMouseDown={stay} aria-disabled={!ready || busy} className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-ink active:opacity-80 aria-disabled:opacity-40">
              <SendHorizontal size={20} className="rtl:-scale-x-100" aria-hidden />
            </button>
          </form>
        </>
      }
    >
      <List chat={chat} me={me} />
    </Sheet>
  );
});

function notice(m: Extract<ChatNote, { kind: 'system' }>, t: T) {
  if (m.what === 'ended') return t(m.winner ? `chat_ended_${m.winner}` : 'chat_ended');
  return t(`chat_${m.what}`, { name: m.name ?? '', target: m.target ?? '' });
}

const List = memo(function List({ chat, me }: { chat: ChatNote[]; me: string }) {
  const { t, lang } = useT();
  const end = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  const stick = useRef(true);
  const mineLast = chat.at(-1);
  const own = !!mineLast && mineLast.kind !== 'system' && mineLast.userId === me;

  // New messages scroll into view unless the reader went back to older ones.
  useLayoutEffect(() => {
    if (stick.current || own) end.current?.scrollIntoView({ block: 'end' });
  }, [chat, own]);
  useEffect(() => {
    const box = end.current?.parentElement?.parentElement;
    if (!box || !end.current) return;
    const seen = new IntersectionObserver(([e]) => {
      stick.current = e.isIntersecting;
      setAtEnd(e.isIntersecting);
    }, { root: box, rootMargin: '0px 0px 48px 0px' });
    seen.observe(end.current);
    // The keyboard makes the list shorter; stay on the newest message.
    const size = new ResizeObserver(() => stick.current && end.current?.scrollIntoView({ block: 'end' }));
    size.observe(box);
    return () => {
      seen.disconnect();
      size.disconnect();
    };
  }, []);

  const time = new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return (
    <div className="flex min-h-full flex-col justify-end pt-1 pb-3">
      {chat.length === 0 && <p className="my-auto py-6 text-center text-secondary">{t('chatEmpty')}</p>}
      <div role="log" aria-live="polite" aria-label={t('chat')}>
      <ol className="flex flex-col">
        {chat.map((m, i) => {
          if (m.kind === 'system') return <li key={m.id} className="my-2 text-center text-[0.8125rem] text-secondary">{notice(m, t)}</li>;
          const prev = chat[i - 1];
          const mine = m.userId === me;
          const first = !prev || prev.kind === 'system' || prev.userId !== m.userId || prev.role !== m.role;
          const Icon = m.role === 'hider' ? EyeOff : Search;
          return (
            <li key={m.id} className={`flex max-w-[84%] flex-col ${mine ? 'items-end self-end' : 'items-start self-start'} ${first ? 'mt-2.5' : 'mt-1'}`}>
              {first && (
                <span className={`mb-1 flex max-w-full items-center gap-1.5 px-1 text-[0.8125rem] font-semibold ${m.role === 'hider' ? 'text-hider' : 'text-[#ff8076]'}`}>
                  <Icon size={13} className="shrink-0" role="img" aria-label={t(m.role)} />
                  <bdi className="truncate">{mine ? t('you') : m.name}</bdi>
                </span>
              )}
              <span className={`flex max-w-full flex-wrap items-baseline justify-end gap-x-2.5 rounded-[1.125rem] px-3.5 py-2 ${mine ? 'rounded-ee-md bg-primary text-ink' : 'rounded-es-md bg-control'}`}>
                <span dir="auto" className="min-w-0 flex-1 basis-auto [overflow-wrap:anywhere]">{m.kind === 'quick' ? t(`quick_${m.quick}`) : m.text}</span>
                <time dateTime={new Date(m.at).toISOString()} dir="ltr" className={`num text-[0.75rem] ${mine ? 'text-ink/65' : 'text-secondary'}`}>{time.format(m.at)}</time>
              </span>
            </li>
          );
        })}
      </ol>
      </div>
      <div ref={end} />
      {!atEnd && (
        <button type="button" onClick={() => end.current?.scrollIntoView({ block: 'end' })} aria-label={t('chatNew')} className="glass-strong sticky bottom-2 mt-2 grid size-11 shrink-0 place-items-center self-center rounded-full">
          <ArrowDown size={19} aria-hidden />
        </button>
      )}
    </div>
  );
});
