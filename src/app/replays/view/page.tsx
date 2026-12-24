import { Suspense } from 'react';
import { ReplayViewer } from '@/components/replay/ReplayViewer';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/replays/view');
export default function Page() {
  return <Suspense><ReplayViewer /></Suspense>;
}
