import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JoinScreen } from '@/components/onboarding/JoinScreen';

export const metadata: Metadata = { title: 'Join' };
export default function Page() {
  return <Suspense><JoinScreen /></Suspense>;
}
