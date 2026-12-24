'use client';

import { motion } from 'framer-motion';
import { MessageCircle } from 'lucide-react';
import { useT } from '@/i18n';
import { press } from '../ui/motion';

/** `wide` spells the word out where there is room for it. */
export function ChatButton({ unread, open, wide }: { unread: number; open: () => void; wide?: boolean }) {
  const { t } = useT();
  const label = unread ? t('chatUnread', { n: unread }) : t('chat');
  return (
    <motion.button
      type="button" {...press} onClick={open} aria-label={label} title={label} aria-haspopup="dialog"
      className={`glass relative flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold ${wide ? 'h-11 px-4 text-[0.9375rem]' : 'size-12'}`}
    >
      <MessageCircle size={wide ? 19 : 21} aria-hidden />
      {wide && t('chat')}
      {unread > 0 && <span aria-hidden className="num absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-seeker px-1 text-[0.8125rem] leading-none font-bold text-ink">{unread > 9 ? '9+' : unread}</span>}
    </motion.button>
  );
}
