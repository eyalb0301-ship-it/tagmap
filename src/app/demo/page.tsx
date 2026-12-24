import { DemoScreen } from '@/components/demo/DemoScreen';
import { pageMeta } from '@/lib/pages';

export const metadata = pageMeta('/demo');
export default function Page() {
  return <DemoScreen />;
}
