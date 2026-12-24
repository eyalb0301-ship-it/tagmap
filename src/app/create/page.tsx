import { CreateScreen } from '@/components/onboarding/CreateScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/create');
export default function Page() {
  return <CreateScreen />;
}
