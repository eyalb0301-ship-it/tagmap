import type { Metadata } from 'next';
import { ReplaysScreen } from '@/components/replay/ReplaysScreen';

export const metadata: Metadata = { title: 'Replays' };
export default function Page() {
  return <ReplaysScreen />;
}
