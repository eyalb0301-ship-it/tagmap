import type { Metadata } from 'next';
import { TutorialScreen } from '@/components/tutorial/TutorialScreen';

export const metadata: Metadata = { title: 'How to play' };
export default function Page() {
  return <TutorialScreen />;
}
