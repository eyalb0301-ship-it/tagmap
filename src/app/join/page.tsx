import type { Metadata } from 'next';
import { Suspense } from 'react';
import { pageMeta } from '@/lib/pages';
import { OG } from '@/lib/og';
import { JoinScreen } from '@/components/onboarding/JoinScreen';

// Invite links land here, so this is the card friends see in the chat.
export const metadata: Metadata = {
  ...pageMeta('/join'),
  openGraph: { ...OG, title: 'הוזמנתם למשחק TagMap', description: 'חברים מחכים לכם למחבואים על מפה חיה. לחצו כדי להצטרף.' },
};
export default function Page() {
  return <Suspense><JoinScreen /></Suspense>;
}
