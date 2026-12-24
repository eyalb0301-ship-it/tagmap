import { TutorialScreen } from '@/components/tutorial/TutorialScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/tutorial');
export default function Page() {
  return <TutorialScreen />;
}
