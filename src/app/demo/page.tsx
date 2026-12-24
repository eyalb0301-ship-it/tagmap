import type { Metadata } from 'next';
import { DemoScreen } from '@/components/demo/DemoScreen';

export const metadata: Metadata = { title: 'Demo' };
export default function Page() {
  return <DemoScreen />;
}
