import type { Metadata } from 'next';
import { PrivacyScreen } from '@/components/settings/PrivacyScreen';

export const metadata: Metadata = { title: 'Privacy and data' };
export default function Page() {
  return <PrivacyScreen />;
}
