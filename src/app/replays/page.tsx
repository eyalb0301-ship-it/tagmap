import { ReplaysScreen } from '@/components/replay/ReplaysScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/replays');
export default function Page() {
  return <ReplaysScreen />;
}
