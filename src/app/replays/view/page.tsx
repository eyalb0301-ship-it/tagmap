import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReplayViewer } from '@/components/replay/ReplayViewer';

export const metadata: Metadata = { title: 'Replay' };
export default function Page() {
  return <Suspense><ReplayViewer /></Suspense>;
}
