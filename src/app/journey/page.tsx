import { JourneyScreen } from '@/components/profile/JourneyScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/journey');
export default function Page() {
  return <JourneyScreen />;
}
