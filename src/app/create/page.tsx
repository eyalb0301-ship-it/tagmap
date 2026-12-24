import type { Metadata } from 'next';
import { CreateScreen } from '@/components/onboarding/CreateScreen';

export const metadata: Metadata = { title: 'יצירת משחק' };
export default function Page() {
  return <CreateScreen />;
}
