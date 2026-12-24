import type { Metadata } from 'next';
import { JourneyScreen } from '@/components/profile/JourneyScreen';

export const metadata: Metadata = { title: 'Our Journey' };
export default function Page() {
  return <JourneyScreen />;
}
