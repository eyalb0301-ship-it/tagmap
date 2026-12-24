import type { Metadata } from 'next';
import { CreateScreen } from '@/components/onboarding/CreateScreen';

export const metadata: Metadata = { title: 'Create game' };
export default function Page() {
  return <CreateScreen />;
}
