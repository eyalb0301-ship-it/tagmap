import { StepsScreen } from '@/components/steps/StepsScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/steps');
export default function Page() {
  return <StepsScreen />;
}
